import { memo, useEffect, useRef, useState } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { TopoNode } from '../../../shared/types';
import { STATUS_LABELS, kindMeta } from '@/lib/kinds';

export interface DeviceNodeData extends Record<string, unknown> {
  node: TopoNode;
  childCount: number;
  onRename: (id: string, name: string) => void;
}

export type DeviceFlowNode = Node<DeviceNodeData, 'device'>;

function DeviceNodeInner({ data, selected }: NodeProps<DeviceFlowNode>) {
  const { node, childCount, onRename } = data;
  const meta = kindMeta(node.kind);
  const Icon = meta.icon;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(node.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(node.name);
  }, [node.name]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== node.name) onRename(node.id, next);
    else setDraft(node.name);
  };

  const ports = node.ports?.length ?? 0;
  const proxies = node.proxies?.length ?? 0;

  return (
    <div
      className="device-card group relative w-[178px] select-none overflow-hidden rounded-[3px] border border-[var(--line)] bg-[var(--surface-node)]"
      style={{ boxShadow: 'var(--node-shadow)' }}
      title={`${meta.label} · ${node.name}`}
    >
      <span
        className="absolute left-0 top-0 h-full w-[3px]"
        style={{ background: meta.color, opacity: selected ? 1 : 0.75 }}
      />
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />

      <div className="flex items-start gap-2 px-3 pb-1.5 pt-2.5">
        <span
          className="mt-[1px] flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border"
          style={{
            borderColor: `${meta.color}55`,
            background: `${meta.color}14`,
            color: meta.color,
          }}
        >
          <Icon size={12} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commit();
                if (event.key === 'Escape') {
                  setDraft(node.name);
                  setEditing(false);
                }
              }}
              className="w-full border-b border-[var(--amber)] bg-transparent text-[12px] font-medium text-[var(--text)] outline-none"
            />
          ) : (
            <div
              className="truncate text-[12px] font-medium leading-[1.35] text-[var(--text)]"
              onDoubleClick={(event) => {
                event.stopPropagation();
                setEditing(true);
              }}
            >
              {node.name}
            </div>
          )}
          <div className="mt-[3px] flex flex-wrap items-center gap-1">
            <span
              className="badge"
              style={{
                borderColor: `${meta.color}44`,
                color: meta.color,
                background: `${meta.color}12`,
              }}
            >
              {meta.short}
            </span>
            {node.status && (
              <span className={`badge badge-status-${node.status}`}>
                {STATUS_LABELS[node.status]}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 px-3 pb-[6px]">
        <span className="badge badge-muted max-w-[104px] truncate" title={node.ip ?? '未填写 IP'}>
          {node.ip || '无 IP'}
        </span>
        {ports > 0 && (
          <span className="badge badge-teal" title={`${ports} 个端口映射`}>
            {ports} 端口
          </span>
        )}
        {proxies > 0 && (
          <span className="badge badge-accent" title={`${proxies} 条反向代理`}>
            {proxies} 反代
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 border-t border-[var(--line-soft)] px-3 py-[4px]">
        <span className="badge badge-muted" title="子设备数量">
          {childCount} 子项
        </span>
        {node.kind === 'dockerGroup' && (
          <span className="badge badge-muted">{node.collapsed ? '折叠' : '展开'}</span>
        )}
        {node.kind === 'host' && typeof node.meta?.mem === 'string' && (
          <span className="badge badge-muted ml-auto max-w-[70px] truncate">{node.meta.mem}</span>
        )}
      </div>
    </div>
  );
}

export default memo(DeviceNodeInner);
