import React, { useEffect, useState } from 'react';
import { CalendarPlus, Edit2, Hash, KeyRound, Loader2, Trash2 } from 'lucide-react';
import { sessionService } from '../services/sessionService';
import { settingsService } from '../services/settingsService';
import { authService } from '../services/authService';
import { useToast } from '../hooks/useToast';
import { Session } from '../types/session';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Modal } from '../components/common/Modal';

export function Settings() {
  const { showSuccess, showError } = useToast();

  const [sessions, setSessions] = useState<Session[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [sessionName, setSessionName] = useState('');
  const [sessionDesc, setSessionDesc] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  const [deletingSession, setDeletingSession] = useState<Session | null>(null);
  const [isDeletingSession, setIsDeletingSession] = useState(false);

  const [idPrefix, setIdPrefix] = useState('BAPS');
  const [savingPrefix, setSavingPrefix] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await sessionService.list();
      setSessions(res.sessions);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load sessions');
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    loadSessions();
    settingsService
      .get()
      .then((res) => setIdPrefix(res.person_id_prefix))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreateModal = () => {
    setEditingSession(null);
    setSessionName('');
    setSessionDesc('');
    setModalOpen(true);
  };

  const openEditModal = (s: Session) => {
    setEditingSession(s);
    setSessionName(s.session_name);
    setSessionDesc(s.description || '');
    setModalOpen(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSession(true);
    try {
      if (editingSession) {
        await sessionService.update(editingSession.id, {
          session_name: sessionName.trim(),
          description: sessionDesc.trim(),
        });
        showSuccess('Session updated');
      } else {
        await sessionService.create({
          session_name: sessionName.trim(),
          description: sessionDesc.trim(),
        });
        showSuccess('Session created');
      }
      setModalOpen(false);
      await loadSessions();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save session');
    } finally {
      setSavingSession(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!deletingSession) return;
    setIsDeletingSession(true);
    try {
      const res = await sessionService.remove(deletingSession.id);
      showSuccess(res.message);
      setDeletingSession(null);
      await loadSessions();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete session');
    } finally {
      setIsDeletingSession(false);
    }
  };

  const handleSavePrefix = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = idPrefix.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(cleaned)) {
      showError('Prefix must be 1-12 letters or numbers (e.g. BAPS or KP)');
      return;
    }
    setSavingPrefix(true);
    try {
      const res = await settingsService.updatePersonPrefix(cleaned);
      setIdPrefix(res.person_id_prefix);
      showSuccess(res.message);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update ID series');
    } finally {
      setSavingPrefix(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showError('New password and confirmation do not match');
      return;
    }
    setSavingPassword(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      showSuccess('Admin password updated successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  const previewPrefix = idPrefix.trim().toUpperCase() || 'BAPS';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Attendance Sessions */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-cream-200">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-charcoal-900">Attendance Sessions</h3>
            <p className="text-xs text-charcoal-700/70">
              Manage sabha and event sessions for attendance
            </p>
          </div>
          <Button size="sm" onClick={openCreateModal} className="whitespace-nowrap shrink-0">
            <CalendarPlus className="h-4 w-4 shrink-0" />
            <span>Add Session</span>
          </Button>
        </div>

        {loadingSessions ? (
          <div className="py-8 flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-saffron-600" />
          </div>
        ) : (
          <div className="divide-y divide-cream-200/70">
            {sessions.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-charcoal-900">{s.session_name}</p>
                  {s.description && (
                    <p className="text-xs text-charcoal-700/70">{s.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => openEditModal(s)}>
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setDeletingSession(s)}
                    disabled={sessions.length <= 1}
                    title={
                      sessions.length <= 1
                        ? 'At least one session must remain'
                        : 'Delete Session'
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Person ID Series */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm space-y-4 self-start">
        <div className="flex items-center gap-2.5 pb-3 border-b border-cream-200">
          <Hash className="h-5 w-5 text-saffron-600" />
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900">Unique Person ID Series</h3>
            <p className="text-xs text-charcoal-700/70">
              Change the ID prefix for all existing and new members
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePrefix} className="space-y-3.5">
          <Input
            label="ID Series Prefix"
            required
            maxLength={12}
            value={idPrefix}
            onChange={(e) => setIdPrefix(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())}
            placeholder="e.g., BAPS or KP"
            helperText={`Preview: ${previewPrefix}-001, ${previewPrefix}-002, ${previewPrefix}-003...`}
          />
          <div className="pt-1">
            <Button type="submit" loading={savingPrefix} className="w-full sm:w-auto">
              Apply Series to All Members
            </Button>
          </div>
        </form>
      </div>

      {/* Change Admin Password */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm space-y-4 self-start lg:col-span-2 lg:max-w-xl">
        <div className="flex items-center gap-2.5 pb-3 border-b border-cream-200">
          <KeyRound className="h-5 w-5 text-saffron-600" />
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900">Admin Security</h3>
            <p className="text-xs text-charcoal-700/70">Update your administrator password</p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-3.5">
          <Input
            label="Current Password"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="New Password"
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            helperText="Minimum 6 characters"
          />
          <Input
            label="Confirm New Password"
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <div className="pt-2">
            <Button type="submit" loading={savingPassword} className="w-full sm:w-auto">
              Update Password
            </Button>
          </div>
        </form>
      </div>

      {/* Edit / Create Session Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSession ? 'Edit Attendance Session' : 'Create Attendance Session'}
      >
        <form onSubmit={handleSaveSession} className="space-y-4">
          <Input
            label="Session Name"
            required
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="e.g., Weekly Sabha"
          />
          <Input
            label="Description"
            value={sessionDesc}
            onChange={(e) => setSessionDesc(e.target.value)}
            placeholder="Optional description"
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingSession}>
              {editingSession ? 'Save Changes' : 'Create Session'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Session Confirmation Modal */}
      <Modal
        isOpen={!!deletingSession}
        onClose={() => setDeletingSession(null)}
        title="Delete Attendance Session"
      >
        {deletingSession && (
          <div className="space-y-4">
            <p className="text-sm text-charcoal-800">
              Are you sure you want to delete{' '}
              <strong>{deletingSession.session_name}</strong>? All attendance records linked to
              this session will also be removed.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setDeletingSession(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={isDeletingSession} onClick={handleDeleteSession}>
                Delete Session
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
