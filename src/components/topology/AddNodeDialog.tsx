import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { KIND_OPTIONS, kindMeta } from '@/lib/kinds';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { NodeKind } from '../../../shared/types';

interface AddNodeDialogProps {
  open: boolean;
  parentPreset?: string | null;
  onClose: () => void;
}

const initialForm = {
  name: '',
  kind: 'vm' as NodeKind,
  parentId: '',
  ip: '',
  port: '',
  service: '',
  notes: '',
};

export default function AddNodeDialog({ open, parentPreset, onClose }: AddNodeDialogProps) {
  const nodes = useTopologyStore((state) => state.nodes);
  const addNode = useTopologyStore((state) => state.addNode);
  const saving = useTopologyStore((state) => state.saving);
  const [form, setForm] = useState(initialForm);

  const parents = useMemo(
    () =>
      nodes.filter((node) =>
        ['internet', 'router', 'switch', 'host', 'vm', 'lxc', 'nas', 'dockerGroup'].includes(node.kind),
      ),
    [nodes],
  );

  useEffect(() => {
    if (!open) return;
    setForm({ ...initialForm, parentId: parentPreset ?? '' });
  }, [open, parentPreset]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = (key: keyof typeof initialForm, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async () => {
    if (!form.name.trim()) return;
    const port = Number(form.port);
    await addNode({
      name: form.name.trim(),
      kind: form.kind,
      parentId: form.parentId || null,
      ip: form.ip.trim() || undefined,
      notes: form.notes.trim() || undefined,
      status: 'online',
      ports: port
        ? [{ port, protocol: 'tcp', service: form.service.trim() || undefined }]
        : [],
    });
    onClose();
  };

  const preview = kindMeta(form.kind);
  const PreviewIcon = preview.icon;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-[440px] animate-fade-up rounded-[4px] border border-[var(--line-strong)] bg-[var(--panel)] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-[2px] border"
              style={{
                borderColor: `${preview.color}55`,
                background: `${preview.color}14`,
                color: preview.color,
              }}
            >
              <PreviewIcon size={14} strokeWidth={1.7} />
            </span>
            <div>
              <div className="font-display text-[14px] font-semibold">新增设备</div>
              <div className="font-mono text-[9px] tracking-[0.14em] text-[var(--dim)]">NEW NODE</div>
            </div>
          </div>
          <button type="button" className="text-[var(--dim)] hover:text-[var(--text)]" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 px-5 py-4">
          <Field label="名称" className="col-span-2">
            <input
              autoFocus
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && void submit()}
              placeholder="例如：飞牛 fnOS"
              className="field"
            />
          </Field>

          <Field label="类型">
            <select
              value={form.kind}
              onChange={(event) => update('kind', event.target.value)}
              className="field"
            >
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="所属父设备">
            <select
              value={form.parentId}
              onChange={(event) => update('parentId', event.target.value)}
              className="field"
            >
              <option value="">不指定</option>
              {parents.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="内网 IP">
            <input
              value={form.ip}
              onChange={(event) => update('ip', event.target.value)}
              placeholder="192.168.1.40"
              className="field"
            />
          </Field>

          <Field label="端口">
            <input
              value={form.port}
              onChange={(event) => update('port', event.target.value.replace(/[^\d]/g, ''))}
              placeholder="8006"
              className="field"
            />
          </Field>

          <Field label="端口用途" className="col-span-2">
            <input
              value={form.service}
              onChange={(event) => update('service', event.target.value)}
              placeholder="Web 控制台 / SSH / API"
              className="field"
            />
          </Field>

          <Field label="备注" className="col-span-2">
            <textarea
              rows={2}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              placeholder="这台设备负责什么"
              className="field"
            />
          </Field>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--line)] px-5 py-3">
          <span className="font-mono text-[9px] text-[var(--dim)]">自动建立与父设备的连线</span>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!form.name.trim() || saving}
              onClick={() => void submit()}
            >
              添加
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <span className="label-xs">{label}</span>
      {children}
    </label>
  );
}
