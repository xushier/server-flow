import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Server, X } from 'lucide-react';
import { useTopologyStore } from '@/store/useTopologyStore';
import type { Rack } from '../../../shared/types';

interface RackDialogProps {
  open: boolean;
  rack: Rack | null;
  onClose: () => void;
  onSaved?: (rack: Rack) => void;
}

const initialForm = {
  name: '',
  roomId: '',
  heightU: '42',
  power: '',
  notes: '',
};

export default function RackDialog({ open, rack, onClose, onSaved }: RackDialogProps) {
  const rooms = useTopologyStore((state) => state.rooms);
  const addRack = useTopologyStore((state) => state.addRack);
  const patchRack = useTopologyStore((state) => state.patchRack);
  const addRoom = useTopologyStore((state) => state.addRoom);
  const saving = useTopologyStore((state) => state.saving);
  const [form, setForm] = useState(initialForm);
  const [roomName, setRoomName] = useState('');
  const [roomFloor, setRoomFloor] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      rack
        ? {
            name: rack.name,
            roomId: rack.roomId ?? '',
            heightU: String(rack.heightU),
            power: rack.power ?? '',
            notes: rack.notes ?? '',
          }
        : initialForm,
    );
    setRoomName('');
    setRoomFloor('');
    setCreatingRoom(false);
  }, [open, rack]);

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

  const createRoom = async () => {
    if (!roomName.trim()) return;
    const room = await addRoom({ name: roomName.trim(), floor: roomFloor.trim() || undefined });
    if (!room) return;
    update('roomId', room.id);
    setRoomName('');
    setRoomFloor('');
    setCreatingRoom(false);
  };

  const submit = async () => {
    if (!form.name.trim()) return;
    const payload = {
      name: form.name.trim(),
      roomId: form.roomId || undefined,
      heightU: Math.max(6, Number(form.heightU) || 42),
      power: form.power.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
    if (rack) {
      await patchRack(rack.id, payload);
      onSaved?.(rack);
    } else {
      const created = await addRack(payload);
      if (!created) return;
      onSaved?.(created);
    }
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-[440px] animate-fade-up rounded-[4px] border border-[var(--line-strong)] bg-[var(--panel)] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-[rgba(var(--amber-rgb),0.4)] bg-[rgba(var(--amber-rgb),0.1)] text-[var(--amber)]">
              <Server size={14} strokeWidth={1.7} />
            </span>
            <div>
              <div className="font-display text-[14px] font-semibold">
                {rack ? '编辑机柜' : '新建机柜'}
              </div>
              <div className="font-mono text-[9px] tracking-[0.14em] text-[var(--dim)]">
                {rack ? 'EDIT RACK' : 'NEW RACK'}
              </div>
            </div>
          </div>
          <button type="button" className="text-[var(--dim)] hover:text-[var(--text)]" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 px-5 py-4">
          <Field label="机柜名称" className="col-span-2">
            <input
              autoFocus
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="例如：网络机柜 A"
              className="field"
            />
          </Field>

          <Field label="房间" className="col-span-2">
            <div className="flex gap-2">
              <select
                value={form.roomId}
                onChange={(event) => update('roomId', event.target.value)}
                className="field flex-1"
              >
                <option value="">未分配房间</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn h-[30px] shrink-0 px-2.5"
                onClick={() => setCreatingRoom((prev) => !prev)}
                title="新建房间"
              >
                <Plus size={12} />
              </button>
            </div>
          </Field>

          {creatingRoom && (
            <div className="col-span-2 grid grid-cols-[1fr_90px_auto] gap-2 rounded-[2px] border border-dashed border-[var(--line-strong)] p-2.5">
              <input
                value={roomName}
                onChange={(event) => setRoomName(event.target.value)}
                placeholder="房间名称"
                className="field"
              />
              <input
                value={roomFloor}
                onChange={(event) => setRoomFloor(event.target.value)}
                placeholder="楼层"
                className="field"
              />
              <button type="button" className="btn px-2.5" disabled={saving} onClick={() => void createRoom()}>
                创建
              </button>
            </div>
          )}

          <Field label="机柜高度 (U)">
            <input
              type="number"
              min={6}
              max={60}
              value={form.heightU}
              onChange={(event) => update('heightU', event.target.value)}
              className="field"
            />
          </Field>
          <Field label="供电">
            <input
              value={form.power}
              onChange={(event) => update('power', event.target.value)}
              placeholder="例如：PDU 8 位 · 10A"
              className="field"
            />
          </Field>
          <Field label="备注" className="col-span-2">
            <textarea
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              rows={2}
              className="field resize-none"
            />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] px-5 py-3">
          <button type="button" className="btn px-3" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary px-3"
            disabled={saving || !form.name.trim()}
            onClick={() => void submit()}
          >
            保存
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="label-xs">{label}</span>
      {children}
    </label>
  );
}
