// Estado de carga de una capa que baja su dato al encenderla. El de todas
// vive en use-map-layer-statuses.ts; cada capa recibe sus controles.

export interface LayerLoadStatus {
  loading: boolean;
  error: string | null;
  ready: boolean;
}

export interface LayerStatusControls {
  start: () => void;
  succeed: () => void;
  fail: (err: unknown, fallback: string) => void;
  reset: () => void;
}

export const IDLE_LAYER_STATUS: LayerLoadStatus = {
  loading: false,
  error: null,
  ready: false,
};
