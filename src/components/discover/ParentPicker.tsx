import type { NodeKind } from '../../../shared/types';
import { useTopologyStore } from '@/store/useTopologyStore';

interface ParentPickerProps {
  value: string;
  onChange: (value: string) => void;
  kinds?: NodeKind[];
  label?: string;
}

const DEFAULT_KINDS: NodeKind[] = ['host', 'vm', 'lxc', 'nas', 'dockerGroup', 'switch', 'router'];

export default function ParentPicker({
  value,
  onChange,
  kinds = DEFAULT_KINDS,
  label = '归入父设备',
}: ParentPickerProps) {
  const nodes = useTopologyStore((state) => state.nodes);
  const options = nodes.filter((node) => kinds.includes(node.kind));

  return (
    <label className="flex flex-col gap-1.5">
      <span className="label-xs">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="field h-[32px]">
        <option value="">不指定（顶层节点）</option>
        {options.map((node) => (
          <option key={node.id} value={node.id}>
            {node.name}
          </option>
        ))}
      </select>
    </label>
  );
}
