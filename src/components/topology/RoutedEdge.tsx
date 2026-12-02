import { memo, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import type { RoutePoint } from '@/utils/routeEdges';

interface RoutedEdgeData extends Record<string, unknown> {
  points?: RoutePoint[];
  /** 由画布统一管理的悬停态：同屏其他连线会降低透明度 */
  active?: boolean;
}

function roundedPath(points: RoutePoint[], radius = 8): string {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let index = 1; index < points.length - 1; index += 1) {
    const prev = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    const inLength = Math.hypot(current.x - prev.x, current.y - prev.y);
    const outLength = Math.hypot(next.x - current.x, next.y - current.y);
    if (!inLength || !outLength) {
      parts.push(`L ${current.x} ${current.y}`);
      continue;
    }
    const r = Math.min(radius, inLength / 2, outLength / 2);
    const inX = current.x - ((current.x - prev.x) / inLength) * r;
    const inY = current.y - ((current.y - prev.y) / inLength) * r;
    const outX = current.x + ((next.x - current.x) / outLength) * r;
    const outY = current.y + ((next.y - current.y) / outLength) * r;
    parts.push(`L ${inX} ${inY}`, `Q ${current.x} ${current.y} ${outX} ${outY}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
}

function labelAnchor(points: RoutePoint[]): RoutePoint {
  if (!points.length) return { x: 0, y: 0 };
  const middle = Math.floor(points.length / 2);
  const from = points[Math.max(0, middle - 1)];
  const to = points[middle];
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

function RoutedEdgeInner(props: EdgeProps) {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style,
    markerEnd,
    label,
    selected,
  } = props;
  const [hovered, setHovered] = useState(false);
  const data = props.data as RoutedEdgeData | undefined;
  const points = data?.points;
  const active = hovered || selected || Boolean(data?.active);

  let path: string;
  let anchor: RoutePoint;
  if (points && points.length > 1) {
    path = roundedPath(points);
    anchor = labelAnchor(points);
  } else {
    const [fallbackPath, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      borderRadius: 8,
      offset: 24,
    });
    path = fallbackPath;
    anchor = { x: labelX, y: labelY };
  }

  return (
    <>
      <g
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {label ? <title>{label}</title> : null}
        <BaseEdge path={path} markerEnd={markerEnd} style={style} />
      </g>
      {label && active && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute rounded-[2px] border border-[var(--line-strong)] bg-[rgba(11,14,12,0.95)] px-1.5 py-0.5 font-mono text-[9px] text-[var(--text)] shadow-[0_8px_20px_-12px_rgba(0,0,0,0.9)]"
            style={{
              transform: `translate(-50%, -50%) translate(${anchor.x}px, ${anchor.y}px)`,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default memo(RoutedEdgeInner);
