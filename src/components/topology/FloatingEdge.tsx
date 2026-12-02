import {
  BaseEdge,
  getBezierPath,
  getSmoothStepPath,
  type EdgeProps,
  type Position,
} from '@xyflow/react';

interface FloatingEdgeData {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
  shape?: 'bezier' | 'smoothstep';
  active?: boolean;
}

/** 非树形结构使用的浮动连线，端点已裁剪到卡片边缘 */
export default function FloatingEdge({ id, data, markerEnd, style }: EdgeProps) {
  const floating = data as unknown as FloatingEdgeData | undefined;
  if (!floating) return null;
  const [path] =
    floating.shape === 'smoothstep'
      ? getSmoothStepPath({
          sourceX: floating.sourceX,
          sourceY: floating.sourceY,
          sourcePosition: floating.sourcePosition,
          targetX: floating.targetX,
          targetY: floating.targetY,
          targetPosition: floating.targetPosition,
          borderRadius: 10,
          offset: 26,
        })
      : getBezierPath({
          sourceX: floating.sourceX,
          sourceY: floating.sourceY,
          sourcePosition: floating.sourcePosition,
          targetX: floating.targetX,
          targetY: floating.targetY,
          targetPosition: floating.targetPosition,
        });
  return (
    <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} interactionWidth={16} />
  );
}
