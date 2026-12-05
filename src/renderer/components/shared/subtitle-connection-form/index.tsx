import { clsx } from 'clsx';
import { useRef, useState, type FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';

export const SubtitleConnectionForm: FC<{
  initialUsername: string;
  hasSavedPassword?: boolean;
  compact?: boolean;
  autoSave?: boolean;
  onSave: (username: string, password?: string) => Promise<void>;
  onSaved?: (username: string) => void;
}> = ({
  initialUsername,
  hasSavedPassword = false,
  compact = false,
  autoSave = false,
  onSave,
  onSaved,
}) => {
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(hasSavedPassword);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const saveSequence = useRef(0);
  const labelClass = compact
    ? 'flex min-h-8 items-center gap-2.5 text-xs text-ink-soft'
    : 'block text-sm';
  const inputClass = compact ? 'w-64 min-w-0' : 'mt-1 w-full';

  async function save(nextUsername: string, nextPassword?: string) {
    const sequence = ++saveSequence.current;
    setSaving(true);
    setMessage('');
    try {
      await onSave(nextUsername.trim(), nextPassword);
      if (sequence !== saveSequence.current) return;
      if (!autoSave) setPassword('');
      setPasswordSaved(true);
      setFailed(false);
      if (!autoSave) setMessage('OpenSubtitles connection saved.');
      onSaved?.(nextUsername.trim());
    } catch {
      if (sequence !== saveSequence.current) return;
      setFailed(true);
      setMessage('Could not save the OpenSubtitles connection.');
    } finally {
      if (sequence === saveSequence.current) setSaving(false);
    }
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!autoSave && !saving && username.trim() && password)
          void save(username, password);
      }}
    >
      <label className={labelClass}>
        <span className={clsx(compact && 'w-55 flex-none')}>Username</span>
        <Input
          className={inputClass}
          size="sm"
          value={username}
          onChange={(value) => {
            setUsername(value);
            if (autoSave && value.trim() && (password || passwordSaved)) {
              void save(value, password || undefined);
            }
          }}
          disabled={!autoSave && saving}
          maxLength={512}
        />
      </label>
      <label className={labelClass}>
        <span className={clsx(compact && 'w-55 flex-none')}>
          Password
          {passwordSaved && <span className="sr-only"> (saved)</span>}
        </span>
        <Input
          className={inputClass}
          size="sm"
          type="password"
          placeholder={passwordSaved ? '••••••••' : undefined}
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (autoSave && username.trim() && value)
              void save(username, value);
          }}
          disabled={!autoSave && saving}
          maxLength={1024}
        />
      </label>
      {!autoSave && (
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={saving || !username.trim() || !password}
        >
          Save
        </Button>
      )}
      {message && (
        <p
          role={failed ? 'alert' : 'status'}
          className={failed ? 'text-sm text-danger' : 'text-sm text-ink-soft'}
        >
          {message}
        </p>
      )}
    </form>
  );
};
