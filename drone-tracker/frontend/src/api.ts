export const API_BASE =
  import.meta.env.VITE_API_BASE ??
  (import.meta.env.DEV ? "http://localhost:8000" : "");

export interface HealthStatus {
  status: string;
  version: string;
  vault_dir: string;
  default_slicer: string;
  frontend_built: boolean;
}

export type BuildStatus = "Active" | "Bench" | "Retired";
export type QualStatus = "dev" | "test" | "prod";

export interface DroneItem {
  id: number;
  name: string;
  status: BuildStatus;
  frame_model: string;
  motor_specs: string;
  thumbnail_rel_path: string | null;
  extra_specs: Record<string, string>;
  created_at: string;
  part_ids: number[];
  latest_fw: string | null;
}

export interface PartItem {
  id: number;
  slug: string;
  name: string;
  material: string;
  qual_status: QualStatus;
  thumbnail_rel_path: string | null;
  notes: string | null;
  files: string[];
  stl_urls: string[];
  folder: string;
  import_summary?: {
    copied: string[];
    kept_in_place: string[];
  };
}

export interface PidAxis {
  p?: number;
  i?: number;
  d?: number;
  f?: number;
}

export interface BFConfigItem {
  id: number;
  drone_id: number;
  firmware_version: string;
  pid_data: {
    roll?: PidAxis;
    pitch?: PidAxis;
    yaw?: PidAxis;
  };
  raw_diff_text: string;
  flight_notes: string;
  created_at: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers:
      init?.body instanceof FormData
        ? undefined
        : { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthStatus>("/api/health"),

  listDrones: () => request<DroneItem[]>("/api/drones"),

  createDrone: (data: {
    name: string;
    status: BuildStatus;
    frame_model: string;
    motor_specs: string;
    extra_specs?: Record<string, string>;
  }) =>
    request<DroneItem>("/api/drones", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  deleteDrone: (id: number) =>
    request<{ deleted: number }>(`/api/drones/${id}`, { method: "DELETE" }),

  uploadDroneThumbnail: (droneId: number, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<DroneItem>(`/api/drones/${droneId}/thumbnail`, {
      method: "POST",
      body: form,
    });
  },

  listParts: () => request<PartItem[]>("/api/parts"),

  createPart: (data: {
    name: string;
    material: string;
    qual_status: QualStatus;
    notes?: string;
    source_files?: string[];
  }) =>
    request<PartItem>("/api/parts", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  pickMacFiles: () =>
    request<{ paths: string[]; vault_parts_dir: string }>(
      "/api/system/pick-files",
      { method: "POST" }
    ),

  importPartFiles: (partId: number, source_files: string[]) =>
    request<PartItem>(`/api/parts/${partId}/import-files`, {
      method: "POST",
      body: JSON.stringify({ source_files }),
    }),

  updatePartQual: (partId: number, qual_status: QualStatus) =>
    request<PartItem>(`/api/parts/${partId}/qualification`, {
      method: "PATCH",
      body: JSON.stringify({ qual_status }),
    }),

  attachPart: (droneId: number, partId: number) =>
    request<{ linked: boolean }>(`/api/drones/${droneId}/parts/${partId}`, {
      method: "POST",
    }),

  openFinder: (partId: number) =>
    request<{ opened: string }>(`/api/parts/${partId}/open-finder`, {
      method: "POST",
    }),

  openSlicer: (partId: number, filename?: string) => {
    const query = filename ? `?filename=${encodeURIComponent(filename)}` : "";
    return request<{ slicer: string; file: string }>(
      `/api/parts/${partId}/open-slicer${query}`,
      { method: "POST" }
    );
  },

  listBfConfigs: (droneId: number) =>
    request<BFConfigItem[]>(`/api/drones/${droneId}/bf-configs`),

  createBfConfig: (
    droneId: number,
    data: {
      firmware_version?: string;
      raw_diff_text: string;
      flight_notes: string;
    }
  ) =>
    request<BFConfigItem>(`/api/drones/${droneId}/bf-configs`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
};