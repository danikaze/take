import { useEffect, useRef, useState, type FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { SubtitleConnectionForm } from '@renderer/components/shared/subtitle-connection-form';
import { Button } from '@renderer/components/ui/button';
import { CloseIcon } from '@renderer/components/ui/icons';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import {
  saveSubtitleConnection,
  subtitleConnectionStatus,
  testSubtitleConnection,
} from '@renderer/state/subtitle-connections';

import type { SettingsSectionProps } from './settings-section';

const SettingsConnections: FC<SettingsSectionProps> = () => {
  const [connection, setConnection] =
    useState<Awaited<ReturnType<typeof subtitleConnectionStatus>>>();
  const [failed, setFailed] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  }>();
  const saveRevision = useRef(0);
  useEffect(() => {
    void subtitleConnectionStatus().then(setConnection, () => setFailed(true));
  }, []);

  async function save(username: string, password?: string) {
    const revision = ++saveRevision.current;
    setSaving(true);
    setTestResult(undefined);
    try {
      await saveSubtitleConnection(username, password);
      if (revision === saveRevision.current) {
        setConnection(
          (current) => current && { ...current, username, configured: true }
        );
      }
    } finally {
      if (revision === saveRevision.current) setSaving(false);
    }
  }

  async function testConnection() {
    const revision = saveRevision.current;
    setTesting(true);
    setTestResult(undefined);
    try {
      const { remaining } = await testSubtitleConnection();
      if (revision === saveRevision.current) {
        const unit = remaining === 1 ? 'download' : 'downloads';
        setTestResult({
          ok: true,
          message: `Connected. ${remaining} ${unit} left today.`,
        });
      }
    } catch (error) {
      if (revision === saveRevision.current) {
        const message =
          error instanceof Error
            ? error.message.replace(
                /^Error invoking remote method '[^']+': Error: /,
                ''
              )
            : 'Could not connect to OpenSubtitles.';
        setTestResult({ ok: false, message });
      }
    } finally {
      setTesting(false);
    }
  }

  return (
    <SettingsGroup title="Connections">
      <h3 className="flex items-center gap-1 text-sm font-medium">
        OpenSubtitles
        <TooltipIcon
          align="start"
          label="OpenSubtitles account requirement"
          className="shrink-0 self-center"
        >
          An account on OpenSubtitles.com is required to search for and download
          subtitles in TAKE.
        </TooltipIcon>
      </h3>
      {failed && (
        <p role="alert">Could not load the OpenSubtitles connection.</p>
      )}
      {connection && !connection.available && (
        <p className="text-sm text-ink-soft">
          The OpenSubtitles application key is missing.
        </p>
      )}
      {connection?.available && (
        <>
          <SubtitleConnectionForm
            initialUsername={connection.username}
            hasSavedPassword={connection.configured}
            compact
            autoSave
            onSave={save}
          />
          <SettingsRow label={null}>
            <Button
              size="sm"
              disabled={!connection.configured || testing || saving}
              onClick={() => void testConnection()}
            >
              {testing ? 'Testing connection…' : 'Test connection'}
            </Button>
            {testResult && (
              <span
                role={testResult.ok ? 'status' : 'alert'}
                className="inline-flex items-center gap-1 text-xs"
              >
                {testResult.ok ? (
                  <span
                    aria-hidden="true"
                    className="text-base leading-none text-green-600"
                  >
                    ✓
                  </span>
                ) : (
                  <CloseIcon size={14} className="shrink-0 text-danger" />
                )}
                {testResult.message}
              </span>
            )}
          </SettingsRow>
        </>
      )}
    </SettingsGroup>
  );
};

export const CONNECTIONS_SECTION = {
  id: 'connections',
  label: 'Connections',
  rows: ['OpenSubtitles username and password', 'Test connection'],
  View: SettingsConnections,
} as const;
