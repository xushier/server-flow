import type { NodeKind } from '../../../shared/types';
import { MenuSelect } from '@/components/ui/Select';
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
      <MenuSelect
        value={value}
        options={[
          { value: '', label: '不指定（顶层节点）' },
          ...options.map((node) => ({ value: node.id, label: node.name })),
        ]}
        onChange={onChange}
        className="w-full"
      />
    </label>
  );
}
