'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DEV_EVENTS, devApi, type DevLevel, type DevMsgType, type DevSimulateResult } from '@/lib/dev';
import { API_URL, DEV_MODE } from '@/lib/env';
import { errorKey } from '@/lib/errors';
import { useLocale, useT } from '@/lib/i18n';
import { useObjects } from '@/lib/queries';

interface Last { object_id: string; event: string; result: DevSimulateResult }

/** Local dev mode only: outbox (what would have been sent) and warning simulator. */
export default function DevPage() {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const objects = useObjects();
  const outbox = useQuery({ queryKey: ['dev', 'outbox'], queryFn: devApi.outbox, refetchInterval: 3000, enabled: DEV_MODE });
  const [objectId, setObjectId] = useState('');
  const [event, setEvent] = useState<string>('wind');
  const [level, setLevel] = useState<DevLevel>('yellow');
  const [last, setLast] = useState<Last | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!DEV_MODE) return <main><p>{t('common.error')}</p></main>;
  const items = objects.data?.items ?? [];
  const selectedId = objectId || items.find((o) => o.location_kind !== 'none')?.id || '';
  const selected = items.find((o) => o.id === selectedId);

  async function simulate(msgType: DevMsgType) {
    setError(null);
    setInfo(null);
    const base = msgType === 'Alert' || !last ? { object_id: selectedId, event } : { object_id: last.object_id, event: last.event };
    try {
      const result = await devApi.simulate({
        ...base, source_level: level, msg_type: msgType, ...(msgType === 'Alert' || !last ? {} : { references: [last.result.reference] }),
      });
      setLast({ ...base, result });
      setInfo(t('dev.simulate.sent', { reference: result.reference }));
      await qc.invalidateQueries({ queryKey: ['objects'] });
      await qc.invalidateQueries({ queryKey: ['dev', 'outbox'] });
    } catch (err) {
      setError(t(errorKey(err)));
    }
  }

  return (
    <main className="stack">
      <h1>{t('dev.title')}</h1>
      <p className="banner">{t('dev.intro')}</p>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>{t('dev.simulate')}</h2>
        {items.length === 0 ? <p className="muted">{t('dev.simulate.noObjects')}</p> : (
          <form className="row" onSubmit={(e) => { e.preventDefault(); void simulate('Alert'); }}>
            <label>{t('dev.simulate.object')}
              <select value={selectedId} onChange={(e) => setObjectId(e.target.value)}>
                {items.map((o) => <option key={o.id} value={o.id}>{o.display_name}</option>)}
              </select>
            </label>
            <label>{t('dev.simulate.event')}
              <select value={event} onChange={(e) => setEvent(e.target.value)}>
                {DEV_EVENTS.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
              </select>
            </label>
            <label>{t('dev.simulate.level')}
              <select value={level} onChange={(e) => setLevel(e.target.value as DevLevel)}>
                {(['yellow', 'orange', 'red'] as const).map((l) => <option key={l} value={l}>{t(`dev.simulate.level.${l}`)}</option>)}
              </select>
            </label>
            <button className="btn btn-primary" type="submit" disabled={!selectedId || selected?.location_kind === 'none'}>{t('dev.simulate.send')}</button>
          </form>
        )}
        {selected?.location_kind === 'none' && <p className="muted">{t('dev.simulate.noLocationHint', { name: selected.display_name })}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p role="status">{info}</p>}
        {last && (
          <div className="row">
            <span className="muted">{t('dev.simulate.last')}: {last.event} · {last.result.source_id}</span>
            <button className="btn" onClick={() => simulate('Update')}>{t('dev.simulate.update')}</button>
            <button className="btn" onClick={() => simulate('Cancel')}>{t('dev.simulate.cancel')}</button>
          </div>
        )}
      </section>

      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{t('dev.outbox')}</h2>
          <button className="btn" onClick={async () => { await devApi.clearOutbox(); await qc.invalidateQueries({ queryKey: ['dev', 'outbox'] }); }}>{t('dev.outbox.clear')}</button>
        </div>
        <p className="muted">{t('dev.outbox.refreshing')}</p>
        {outbox.data?.length === 0 && <p className="muted">{t('dev.outbox.empty')}</p>}
        {outbox.data && outbox.data.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table data-testid="outbox">
              <thead><tr><th>{t('dev.outbox.time')}</th><th>{t('dev.outbox.channel')}</th><th>{t('dev.outbox.to')}</th><th>{t('dev.outbox.message')}</th></tr></thead>
              <tbody>
                {outbox.data.map((m) => (
                  <tr key={m.id} data-testid="outbox-row">
                    <td>{new Date(m.at).toLocaleTimeString(locale === 'nb' ? 'nb-NO' : 'en-GB')}</td>
                    <td>{m.channel}</td>
                    <td>{m.to}</td>
                    <td>{m.title && <strong>{m.title}: </strong>}{m.body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p><a href={`${API_URL}/v1/health/ingest`} target="_blank" rel="noreferrer">{t('dev.health')}</a></p>
    </main>
  );
}
