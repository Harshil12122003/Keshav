import { Router, Response } from 'express';
import ExcelJS from 'exceljs';
import { query, queryOne, SqlParam } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import {
  formatKolkataDate,
  formatKolkataDateTime,
  formatKolkataTime,
  getKolkataMonthRange,
  getKolkataWeekRange,
  getTodayKolkataDate,
} from '../utils/time';

const router = Router();
router.use(requireAuth);

interface ReportRow {
  person_code: string;
  full_name: string;
  session_name: string;
  attendance_date: string;
  status: string;
  marked_at: string;
}

async function queryReportRows(params: {
  startDate?: string;
  endDate?: string;
  sessionId?: number | null;
  personId?: number | null;
}): Promise<ReportRow[]> {
  const conditions: string[] = [];
  const sqlParams: SqlParam[] = [];

  if (params.startDate) {
    sqlParams.push(params.startDate);
    conditions.push(`a.attendance_date >= $${sqlParams.length}`);
  }
  if (params.endDate) {
    sqlParams.push(params.endDate);
    conditions.push(`a.attendance_date <= $${sqlParams.length}`);
  }
  if (params.sessionId && Number.isInteger(params.sessionId)) {
    sqlParams.push(params.sessionId);
    conditions.push(`a.session_id = $${sqlParams.length}`);
  }
  if (params.personId && Number.isInteger(params.personId)) {
    sqlParams.push(params.personId);
    conditions.push(`a.person_id = $${sqlParams.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return query<ReportRow>(
    `SELECT
       p.person_code,
       p.full_name,
       s.session_name,
       a.attendance_date,
       a.status,
       a.marked_at
     FROM attendance a
     JOIN people p ON p.id = a.person_id
     JOIN sessions s ON s.id = a.session_id
     ${whereClause}
     ORDER BY a.attendance_date DESC, p.person_code ASC`,
    sqlParams
  );
}

async function buildSummary(rows: ReportRow[]) {
  const regRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM people');
  const totalRegistered = regRow?.cnt ?? 0;
  const totalPresent = rows.filter((r) => r.status === 'Present').length;
  const totalAbsent = rows.filter((r) => r.status === 'Absent').length;
  const totalRecords = rows.length;
  const attendancePercentage =
    totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 1000) / 10 : 0;

  return {
    total_registered: totalRegistered,
    total_records: totalRecords,
    total_present: totalPresent,
    total_absent: totalAbsent,
    attendance_percentage: attendancePercentage,
  };
}

router.get(
  '/daily',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayKolkataDate();
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const rows = await queryReportRows({ startDate: date, endDate: date, sessionId });
    res.json({
      report_type: 'Daily Attendance Report',
      date,
      summary: await buildSummary(rows),
      records: rows,
    });
  })
);

router.get(
  '/weekly',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const anchor = typeof req.query.date === 'string' ? req.query.date : undefined;
    const range = getKolkataWeekRange(anchor);
    const startDate =
      typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
        ? req.query.startDate
        : range.start;
    const endDate =
      typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
        ? req.query.endDate
        : range.end;
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const rows = await queryReportRows({ startDate, endDate, sessionId });
    res.json({
      report_type: 'Weekly Attendance Report',
      start_date: startDate,
      end_date: endDate,
      summary: await buildSummary(rows),
      records: rows,
    });
  })
);

router.get(
  '/monthly',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const range = getKolkataMonthRange(month);
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const rows = await queryReportRows({ startDate: range.start, endDate: range.end, sessionId });
    res.json({
      report_type: 'Monthly Attendance Report',
      start_date: range.start,
      end_date: range.end,
      summary: await buildSummary(rows),
      records: rows,
    });
  })
);

router.get(
  '/individual',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const personId = req.query.personId ? Number(req.query.personId) : null;
    if (!personId || !Number.isInteger(personId)) {
      res.status(400).json({ error: 'personId is required for Individual Attendance Report' });
      return;
    }
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const rows = await queryReportRows({ startDate, endDate, sessionId, personId });
    res.json({
      report_type: 'Individual Attendance Report',
      summary: await buildSummary(rows),
      records: rows,
    });
  })
);

router.get(
  '/export',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'daily';
    const format = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'csv';
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const personId = req.query.personId ? Number(req.query.personId) : null;

    let startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    let endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayKolkataDate();

    let title = 'Daily Attendance Report';
    if (type === 'daily') {
      startDate = date;
      endDate = date;
      title = `Daily Attendance Report (${formatKolkataDate(date)})`;
    } else if (type === 'weekly') {
      const r = getKolkataWeekRange(date);
      startDate = startDate || r.start;
      endDate = endDate || r.end;
      title = `Weekly Attendance Report (${formatKolkataDate(startDate)} - ${formatKolkataDate(endDate)})`;
    } else if (type === 'monthly') {
      const month = typeof req.query.month === 'string' ? req.query.month : undefined;
      const r = getKolkataMonthRange(month);
      startDate = startDate || r.start;
      endDate = endDate || r.end;
      title = `Monthly Attendance Report (${formatKolkataDate(startDate)} - ${formatKolkataDate(endDate)})`;
    } else if (type === 'individual') {
      title = 'Individual Attendance Report';
    } else if (type === 'session') {
      title = 'Session-wise Attendance Report';
    }

    let sessionLabel = 'All Sessions';
    if (sessionId && Number.isInteger(sessionId)) {
      const sess = await queryOne<{ session_name: string }>(
        'SELECT session_name FROM sessions WHERE id = $1',
        [sessionId]
      );
      if (sess) sessionLabel = sess.session_name;
    }

    const rows = await queryReportRows({ startDate, endDate, sessionId, personId });
    const summary = await buildSummary(rows);
    const generatedAt = formatKolkataDateTime(new Date().toISOString());

    if (format === 'csv') {
      const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
      const lines = [
        escapeCsv('Keshavpark Sabha – Admin Attendance Report'),
        escapeCsv(title),
        `${escapeCsv('Generated On')},${escapeCsv(generatedAt)}`,
        `${escapeCsv('Session')},${escapeCsv(sessionLabel)}`,
        `${escapeCsv('Total Registered')},${summary.total_registered},${escapeCsv('Present')},${summary.total_present},${escapeCsv('Absent')},${summary.total_absent},${escapeCsv('Attendance %')},${summary.attendance_percentage}%`,
        '',
        ['Person ID', 'Person Name', 'Session', 'Attendance Date', 'Status', 'Marked Date & Time (IST)']
          .map(escapeCsv)
          .join(','),
        ...rows.map((r) =>
          [
            r.person_code,
            r.full_name,
            r.session_name,
            formatKolkataDate(r.attendance_date),
            r.status,
            `${formatKolkataDate(r.marked_at)} ${formatKolkataTime(r.marked_at)}`,
          ]
            .map(escapeCsv)
            .join(',')
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="baps-attendance-${type}-${getTodayKolkataDate()}.csv"`
      );
      res.send('\uFEFF' + lines.join('\r\n'));
      return;
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Attendance Report');

      sheet.addRow(['Keshavpark Sabha – Admin Attendance Management System']);
      sheet.getRow(1).font = { bold: true, size: 14, color: { argb: 'FFD9531E' } };
      sheet.addRow([title]);
      sheet.getRow(2).font = { bold: true, size: 11 };
      sheet.addRow([`Generated On: ${generatedAt}`, `Session: ${sessionLabel}`]);
      sheet.addRow([
        `Total Registered: ${summary.total_registered}`,
        `Present: ${summary.total_present}`,
        `Absent: ${summary.total_absent}`,
        `Attendance %: ${summary.attendance_percentage}%`,
      ]);
      sheet.addRow([]);

      const headerRow = sheet.addRow([
        'Person ID',
        'Person Name',
        'Session',
        'Attendance Date',
        'Status',
        'Marked Time (IST)',
      ]);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFD9531E' },
        };
      });

      for (const r of rows) {
        sheet.addRow([
          r.person_code,
          r.full_name,
          r.session_name,
          formatKolkataDate(r.attendance_date),
          r.status,
          `${formatKolkataDate(r.marked_at)} ${formatKolkataTime(r.marked_at)}`,
        ]);
      }

      sheet.columns = [
        { width: 14 },
        { width: 26 },
        { width: 20 },
        { width: 20 },
        { width: 12 },
        { width: 28 },
      ];

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="baps-attendance-${type}-${getTodayKolkataDate()}.xlsx"`
      );
      await workbook.xlsx.write(res);
      res.end();
      return;
    }

    if (format === 'pdf') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const PDFDocument = require('pdfkit') as typeof import('pdfkit');
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="baps-attendance-${type}-${getTodayKolkataDate()}.pdf"`
      );
      doc.pipe(res);

      doc.fontSize(16).fillColor('#D9531E').text('Keshavpark Sabha', { align: 'center' });
      doc.fontSize(12).fillColor('#1F1712').text(title, { align: 'center' });
      doc.moveDown(0.4);
      doc
        .fontSize(9)
        .fillColor('#4A3B32')
        .text(`Generated On: ${generatedAt}   |   Session: ${sessionLabel}`, { align: 'center' });
      doc
        .fontSize(9)
        .text(
          `Total Registered: ${summary.total_registered}   |   Present: ${summary.total_present}   |   Absent: ${summary.total_absent}   |   Attendance: ${summary.attendance_percentage}%`,
          { align: 'center' }
        );
      doc.moveDown(1);

      const colX = [40, 105, 225, 315, 395, 450];
      const drawHeader = (y: number) => {
        doc.rect(40, y, 515, 20).fill('#D9531E');
        doc.fillColor('#FFFFFF').fontSize(8.5);
        doc.text('Person ID', colX[0] + 4, y + 6, { width: 60 });
        doc.text('Name', colX[1] + 4, y + 6, { width: 115 });
        doc.text('Session', colX[2] + 4, y + 6, { width: 85 });
        doc.text('Date', colX[3] + 4, y + 6, { width: 75 });
        doc.text('Status', colX[4] + 4, y + 6, { width: 50 });
        doc.text('Marked Time', colX[5] + 4, y + 6, { width: 100 });
      };

      let y = doc.y;
      drawHeader(y);
      y += 22;

      doc.fontSize(8).fillColor('#1F1712');
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (y > 760) {
          doc.addPage();
          y = 40;
          drawHeader(y);
          y += 22;
          doc.fontSize(8).fillColor('#1F1712');
        }
        if (i % 2 === 1) {
          doc.rect(40, y - 2, 515, 18).fill('#FAF6EE');
          doc.fillColor('#1F1712');
        }
        doc.text(r.person_code, colX[0] + 4, y + 2, { width: 60 });
        doc.text(r.full_name, colX[1] + 4, y + 2, { width: 115, ellipsis: true });
        doc.text(r.session_name, colX[2] + 4, y + 2, { width: 85, ellipsis: true });
        doc.text(formatKolkataDate(r.attendance_date), colX[3] + 4, y + 2, { width: 75 });
        doc
          .fillColor(r.status === 'Present' ? '#15803D' : '#B91C1C')
          .text(r.status, colX[4] + 4, y + 2, { width: 50 });
        doc
          .fillColor('#1F1712')
          .text(formatKolkataTime(r.marked_at), colX[5] + 4, y + 2, { width: 100 });
        y += 18;
      }

      if (rows.length === 0) {
        doc
          .moveDown(1)
          .fontSize(10)
          .fillColor('#4A3B32')
          .text('No attendance records found for the selected criteria.', { align: 'center' });
      }

      doc.end();
      return;
    }

    res.status(400).json({ error: 'Unsupported export format. Use pdf, xlsx, or csv.' });
  })
);

export default router;
