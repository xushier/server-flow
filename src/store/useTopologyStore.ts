import { create } from 'zustand';
import { api } from '@/lib/api';
import type { BulkNodeInput, Rack, Room, TopoEdge, TopoNode, TopologyPayload } from '../../shared/types';
import { computeAutoLayout } from '@/utils/layout';

interface Snapshot {
  nodes: TopoNode[];
  edges: TopoEdge[];
  rooms: Room[];
  racks: Rack[];
}

interface TopoStore {
  nodes: TopoNode[];
  edges: TopoEdge[];
  rooms: Room[];
  racks: Rack[];
  updatedAt: string;
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  probing: boolean;
  error: string | null;
  toast: string | null;
  selectedId: string | null;
  history: Snapshot[];

  load: () => Promise<void>;
  probeStatus: (silent?: boolean) => Promise<void>;
  select: (id: string | null) => void;
  setLocalPosition: (id: string, position: { x: number; y: number }) => void;
  persistPositions: (positions: Array<{ id: string; x: number; y: number }>) => Promise<void>;
  applyLayout: () => Promise<void>;
  patchNode: (id: string, patch: Partial<TopoNode>) => Promise<void>;
  addNode: (input: Partial<TopoNode>) => Promise<void>;
  bulkAdd: (inputs: BulkNodeInput[], parentId?: string | null) => Promise<number>;
  deleteNode: (id: string) => Promise<void>;
  addEdge: (input: Partial<TopoEdge>) => Promise<void>;
  deleteEdge: (id: string) => Promise<void>;
  addRoom: (input: Partial<Room>) => Promise<Room | null>;
  patchRoom: (id: string, patch: Partial<Room>) => Promise<void>;
  deleteRoom: (id: string) => Promise<void>;
  addRack: (input: Partial<Rack>) => Promise<Rack | null>;
  patchRack: (id: string, patch: Partial<Rack>) => Promise<void>;
  deleteRack: (id: string) => Promise<void>;
  undo: () => Promise<void>;
  notify: (message: string) => void;
  clearError: () => void;
}

const snapshotOf = (state: TopoStore): Snapshot => ({
  nodes: state.nodes,
  edges: state.edges,
  rooms: state.rooms,
  racks: state.racks,
});

const applyTopology = (payload: TopologyPayload) => ({
  nodes: payload.nodes,
  edges: payload.edges,
  rooms: payload.rooms ?? [],
  racks: payload.racks ?? [],
  updatedAt: payload.updatedAt,
  loaded: true,
  saving: false,
});

export const useTopologyStore = create<TopoStore>()((set, get) => ({
  nodes: [],
  edges: [],
  rooms: [],
  racks: [],
  updatedAt: '',
  loaded: false,
  loading: false,
  saving: false,
  probing: false,
  error: null,
  toast: null,
  selectedId: null,
  history: [],

  load: async () => {
    set({ loading: true, error: null });
    try {
      const payload = await api.getTopology();
      set({ ...applyTopology(payload), loading: false });
    } catch (error) {
      set({ loading: false, error: (error as Error).message });
    }
  },

  select: (id) => set({ selectedId: id }),

  probeStatus: async (silent = false) => {
    if (get().probing) return;
    set({ probing: true });
    try {
      const { topology, checked, online } = await api.probeStatus();
      const probed = new Map(
        topology.nodes.map((node) => [node.id, { status: node.status, meta: node.meta }]),
      );
      // 只合并状态与探测时间，避免定时探测覆盖正在拖动的节点位置
      set((state) => ({
        nodes: state.nodes.map((node) => {
          const next = probed.get(node.id);
          return next ? { ...node, ...next } : node;
        }),
        probing: false,
      }));
      if (checked && !silent) get().notify(`在线探测完成：${online}/${checked} 台在线`);
    } catch (error) {
      set({ probing: false, error: (error as Error).message });
    }
  },

  setLocalPosition: (id, position) =>
    set((state) => ({
      nodes: state.nodes.map((node) => (node.id === id ? { ...node, position } : node)),
    })),

  persistPositions: async (positions) => {
    try {
      await api.saveLayout(positions);
      set({ updatedAt: new Date().toISOString(), error: null });
    } catch (error) {
      set({ error: (error as Error).message });
    }
  },

  applyLayout: async () => {
    const { nodes, edges } = get();
    const positions = computeAutoLayout(nodes, edges);
    set((state) => ({
      history: [...state.history.slice(-9), snapshotOf(state)],
      nodes: state.nodes.map((node) => ({
        ...node,
        position: positions[node.id] ?? node.position,
      })),
    }));
    await get().persistPositions(
      Object.entries(positions).map(([id, position]) => ({ id, ...position })),
    );
    get().notify('已重新排布拓扑');
  },

  patchNode: async (id, patch) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.patchNode(id, patch);
      set(applyTopology(topology));
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  addNode: async (input) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.addNode(input);
      set(applyTopology(topology));
      get().notify(`已添加「${input.name ?? '新设备'}」`);
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  bulkAdd: async (inputs, parentId) => {
    if (!inputs.length) return 0;
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology, nodes } = await api.bulkAddNodes(inputs, parentId);
      set(applyTopology(topology));
      get().notify(`已导入 ${nodes.length} 个节点`);
      return nodes.length;
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
      return 0;
    }
  },

  deleteNode: async (id) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.deleteNode(id);
      set({ ...applyTopology(topology), selectedId: null });
      get().notify('节点已删除，可使用撤销恢复');
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  addEdge: async (input) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.addEdge(input);
      set(applyTopology(topology));
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  deleteEdge: async (id) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.deleteEdge(id);
      set(applyTopology(topology));
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  addRoom: async (input) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { room, topology } = await api.addRoom(input);
      set(applyTopology(topology));
      get().notify(`已添加房间「${room.name}」`);
      return room;
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
      return null;
    }
  },

  patchRoom: async (id, patch) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.patchRoom(id, patch);
      set(applyTopology(topology));
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  deleteRoom: async (id) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.deleteRoom(id);
      set(applyTopology(topology));
      get().notify('房间已删除');
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  addRack: async (input) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { rack, topology } = await api.addRack(input);
      set(applyTopology(topology));
      get().notify(`已添加机柜「${rack.name}」`);
      return rack;
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
      return null;
    }
  },

  patchRack: async (id, patch) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.patchRack(id, patch);
      set(applyTopology(topology));
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  deleteRack: async (id) => {
    set((state) => ({ saving: true, history: [...state.history.slice(-9), snapshotOf(state)] }));
    try {
      const { topology } = await api.deleteRack(id);
      set(applyTopology(topology));
      get().notify('机柜已删除，设备已下架');
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  undo: async () => {
    const { history } = get();
    if (!history.length) return;
    const previous = history[history.length - 1];
    set({ history: history.slice(0, -1), saving: true });
    try {
      const { topology } = await api.importJson(previous);
      set(applyTopology(topology));
      get().notify('已撤销上一步操作');
    } catch (error) {
      set({ saving: false, error: (error as Error).message });
    }
  },

  notify: (message) => {
    set({ toast: message });
    window.setTimeout(() => {
      if (get().toast === message) set({ toast: null });
    }, 2600);
  },

  clearError: () => set({ error: null }),
}));
