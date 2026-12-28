import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Box,
  Cpu,
  FileCode2,
  FolderOpen,
  GitCompare,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from "lucide-react";
import {
  API_BASE,
  api,
  type BFConfigItem,
  type BuildStatus,
  type DroneItem,
  type PartItem,
  type QualStatus,
} from "./api";
import { StlPreview } from "./components/StlPreview";

const QUAL_META: Record<QualStatus, { label: string; badge: string }> = {
  dev: {
    label: "Development",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  test: {
    label: "Test",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  prod: {
    label: "Production Qualified",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
};

const STATUS_BADGE: Record<BuildStatus, string> = {
  Active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  Bench: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  Retired: "bg-zinc-700/40 text-zinc-400 border-zinc-700",
};

const SAMPLE_BF_DIFF = `# Betaflight / STM32F7X2 (S7X2) 4.5.1 Jul 21 2026 / 14:10:05
set p_pitch = 52
set i_pitch = 94
set d_pitch = 46
set f_pitch = 130
set p_roll = 48
set i_roll = 88
set d_roll = 42
set f_roll = 125
set p_yaw = 45
set i_yaw = 90
set f_yaw = 120`;

export default function App() {
  const [nav, setNav] = useState<"hangar" | "vault">("hangar");
  const [drones, setDrones] = useState<DroneItem[]>([]);
  const [parts, setParts] = useState<PartItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<"All" | BuildStatus>("All");

  const [selectedDroneId, setSelectedDroneId] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<"specs" | "parts" | "bf">("specs");
  const [bfConfigs, setBfConfigs] = useState<BFConfigItem[]>([]);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  const [showNewDrone, setShowNewDrone] = useState(false);
  const [showNewPart, setShowNewPart] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean>(true);

  // Form states
  const [droneForm, setDroneForm] = useState({
    name: "",
    status: "Active" as BuildStatus,
    frame_model: "",
    motor_specs: "",
    fc_esc: "",
    vtx: "",
  });

  const [partForm, setPartForm] = useState({
    name: "",
    material: "TPU 95A",
    qual_status: "dev" as QualStatus,
    notes: "",
  });

  const [selectedSourceFiles, setSelectedSourceFiles] = useState<string[]>([]);
  const [vaultDirLabel, setVaultDirLabel] = useState<string>("~/DroneCatalog");
  const [vaultBaseDir, setVaultBaseDir] = useState<string>(
    "~/DroneCatalog/parts"
  );
  const [pickingFiles, setPickingFiles] = useState(false);

  const [bfForm, setBfForm] = useState({
    firmware_version: "",
    raw_diff_text: "",
    flight_notes: "",
  });

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3400);
  };

  const refreshAll = useCallback(async () => {
    try {
      const [dList, pList, health] = await Promise.all([
        api.listDrones(),
        api.listParts(),
        api.getHealth().catch(() => null),
      ]);
      setDrones(dList);
      setParts(pList);
      if (health?.vault_dir) {
        setVaultDirLabel(health.vault_dir);
        setVaultBaseDir(`${health.vault_dir}/parts`);
      }
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (selectedDroneId !== null) {
      api
        .listBfConfigs(selectedDroneId)
        .then((list) => {
          setBfConfigs(list);
          setCompareIds([]);
        })
        .catch(() => notify("Could not load Betaflight logs"));
    }
  }, [selectedDroneId]);

  const selectedDrone =
    drones.find((d) => d.id === selectedDroneId) ?? null;

  const previewSlug =
    partForm.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "{part-slug}";

  const suggestedTargetDir = `${vaultBaseDir}/${previewSlug}/${partForm.qual_status}`;

  // --- Handlers ---
  const handleCreateDrone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!droneForm.name.trim() || !droneForm.frame_model.trim()) return;
    const extra_specs: Record<string, string> = {};
    if (droneForm.fc_esc.trim()) {
      extra_specs["FC / ESC Stack"] = droneForm.fc_esc.trim();
    }
    if (droneForm.vtx.trim()) {
      extra_specs["Video System"] = droneForm.vtx.trim();
    }

    const created = await api.createDrone({
      name: droneForm.name.trim(),
      status: droneForm.status,
      frame_model: droneForm.frame_model.trim(),
      motor_specs: droneForm.motor_specs.trim() || "Unspecified Motors",
      extra_specs,
    });
    setDroneForm({
      name: "",
      status: "Active",
      frame_model: "",
      motor_specs: "",
      fc_esc: "",
      vtx: "",
    });
    setShowNewDrone(false);
    await refreshAll();
    setSelectedDroneId(created.id);
    notify(`Created build "${created.name}"`);
  };

  const handleDeleteDrone = async (drone: DroneItem) => {
    if (!window.confirm(`Delete "${drone.name}" and its tuning snapshots?`)) {
      return;
    }
    await api.deleteDrone(drone.id);
    if (selectedDroneId === drone.id) setSelectedDroneId(null);
    await refreshAll();
    notify(`Removed "${drone.name}"`);
  };

  const handlePhotoUpload = async (droneId: number, file?: File) => {
    if (!file) return;
    await api.uploadDroneThumbnail(droneId, file);
    await refreshAll();
    notify("Generated WebP thumbnail in ~/DroneCatalog/media/thumbs");
  };

  const handlePickFilesForModal = async () => {
    setPickingFiles(true);
    try {
      const res = await api.pickMacFiles();
      if (res.vault_parts_dir) setVaultBaseDir(res.vault_parts_dir);
      if (res.paths.length > 0) {
        setSelectedSourceFiles((prev) =>
          Array.from(new Set([...prev, ...res.paths]))
        );
      }
    } finally {
      setPickingFiles(false);
    }
  };

  const handleImportToExistingPart = async (part: PartItem) => {
    const picked = await api.pickMacFiles();
    if (picked.paths.length === 0) return;
    const updated = await api.importPartFiles(part.id, picked.paths);
    await refreshAll();
    const copiedCount = updated.import_summary?.copied.length ?? 0;
    const keptCount = updated.import_summary?.kept_in_place.length ?? 0;
    notify(
      `Imported into ${part.slug}/${part.qual_status}: ${copiedCount} copied, ${keptCount} already in folder`
    );
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partForm.name.trim()) return;
    const created = await api.createPart({
      name: partForm.name.trim(),
      material: partForm.material.trim() || "TPU 95A",
      qual_status: partForm.qual_status,
      notes: partForm.notes.trim() || undefined,
      source_files: selectedSourceFiles,
    });
    setPartForm({
      name: "",
      material: "TPU 95A",
      qual_status: "dev",
      notes: "",
    });
    setSelectedSourceFiles([]);
    setShowNewPart(false);
    await refreshAll();

    const copiedCount = created.import_summary?.copied.length ?? 0;
    notify(
      copiedCount > 0
        ? `Created "${created.name}" & copied ${copiedCount} file(s) into ${created.folder}`
        : `Initialized ${created.folder}`
    );
  };

  const handleQualChange = async (part: PartItem, nextStatus: QualStatus) => {
    const updated = await api.updatePartQual(part.id, nextStatus);
    await refreshAll();
    notify(`Moved "${updated.name}" files → ${nextStatus}/ folder`);
  };

  const handleAttachPart = async (droneId: number, partId: number) => {
    await api.attachPart(droneId, partId);
    await refreshAll();
    notify("Linked TPU/Extension part to build");
  };

  const handleOpenFinder = async (part: PartItem) => {
    const res = await api.openFinder(part.id);
    notify(`Opened Finder: ${res.opened}`);
  };

  const handleOpenSlicer = async (part: PartItem) => {
    try {
      const res = await api.openSlicer(part.id);
      notify(`Sent ${res.file} to ${res.slicer}`);
    } catch {
      notify(
        "Import or drop a .stl, .3mf, or .step file into this part's folder first"
      );
    }
  };

  const handleAddBfConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDrone) return;
    if (!bfForm.raw_diff_text.trim() && !bfForm.flight_notes.trim()) return;
    await api.createBfConfig(selectedDrone.id, {
      firmware_version: bfForm.firmware_version.trim() || undefined,
      raw_diff_text: bfForm.raw_diff_text,
      flight_notes: bfForm.flight_notes,
    });
    setBfForm({ firmware_version: "", raw_diff_text: "", flight_notes: "" });
    const updated = await api.listBfConfigs(selectedDrone.id);
    setBfConfigs(updated);
    await refreshAll();
    notify("Saved Betaflight tuning snapshot");
  };

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length === 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const filteredDrones =
    statusFilter === "All"
      ? drones
      : drones.filter((d) => d.status === statusFilter);

  const attachedParts = selectedDrone
    ? parts.filter((p) => selectedDrone.part_ids.includes(p.id))
    : [];
  const availablePartsToAttach = selectedDrone
    ? parts.filter((p) => !selectedDrone.part_ids.includes(p.id))
    : [];

  const comparedPair =
    compareIds.length === 2
      ? [
          bfConfigs.find((c) => c.id === compareIds[0]),
          bfConfigs.find((c) => c.id === compareIds[1]),
        ]
      : null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Navigation */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              onClick={() => {
                setSelectedDroneId(null);
                setNav("hangar");
              }}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Cpu className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <span className="font-bold tracking-tight text-white">
                  HangarOS
                </span>
                <span className="block text-[11px] font-mono text-zinc-500">
                  {vaultDirLabel}
                </span>
              </div>
            </button>

            <nav className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
              <button
                onClick={() => {
                  setSelectedDroneId(null);
                  setNav("hangar");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  nav === "hangar"
                    ? "bg-zinc-800 text-white shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                The Hangar ({drones.length})
              </button>
              <button
                onClick={() => {
                  setSelectedDroneId(null);
                  setNav("vault");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  nav === "vault"
                    ? "bg-zinc-800 text-white shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                CAD & 3D Print Vault ({parts.length})
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-mono px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
                apiOnline
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                  : "bg-rose-500/10 text-rose-400 border-rose-500/30"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  apiOnline ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
              {apiOnline ? "HangarOS Online" : "Backend Offline"}
            </span>
            <button
              onClick={() => void refreshAll()}
              title="Rescan SQLite & ~/DroneCatalog folders"
              className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {!apiOnline && (
        <div className="bg-rose-950/60 border-b border-rose-800/60 px-6 py-3 text-sm text-rose-200 text-center">
          HangarOS backend is not reachable. Start it from the repo root with{" "}
          <code className="font-mono bg-rose-900/60 px-2 py-0.5 rounded">
            ./start.sh
          </code>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-6 py-8 flex-1">
        {/* VIEW 1: SELECTED DRONE WORKSPACE */}
        {selectedDrone ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setSelectedDroneId(null)}
                  className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-white">
                      {selectedDrone.name}
                    </h1>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                        STATUS_BADGE[selectedDrone.status]
                      }`}
                    >
                      {selectedDrone.status}
                    </span>
                    {selectedDrone.latest_fw && (
                      <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        {selectedDrone.latest_fw}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-zinc-400 mt-0.5">
                    {selectedDrone.frame_model} • {selectedDrone.motor_specs}
                  </p>
                </div>
              </div>

              <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 text-sm text-zinc-200 transition">
                <Upload className="w-4 h-4 text-emerald-400" />
                Upload Build Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    void handlePhotoUpload(
                      selectedDrone.id,
                      e.target.files?.[0]
                    )
                  }
                />
              </label>
            </div>

            {/* Detail Sub-tabs */}
            <div className="flex gap-2 border-b border-zinc-800 pb-3">
              <button
                onClick={() => setDetailTab("specs")}
                className={`px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition ${
                  detailTab === "specs"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Wrench className="w-4 h-4" />
                Specs & Gallery
              </button>
              <button
                onClick={() => setDetailTab("parts")}
                className={`px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition ${
                  detailTab === "parts"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Layers className="w-4 h-4" />
                TPU & Extensions ({attachedParts.length})
              </button>
              <button
                onClick={() => setDetailTab("bf")}
                className={`px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition ${
                  detailTab === "bf"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <FileCode2 className="w-4 h-4" />
                Betaflight Tuning ({bfConfigs.length})
              </button>
            </div>

            {/* TAB 1: SPECS & GALLERY */}
            {detailTab === "specs" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-1 bg-zinc-900/60 border border-zinc-800 rounded-2xl overflow-hidden">
                  {selectedDrone.thumbnail_rel_path ? (
                    <img
                      src={`${API_BASE}${selectedDrone.thumbnail_rel_path}`}
                      alt={selectedDrone.name}
                      className="w-full h-60 object-cover"
                    />
                  ) : (
                    <div className="h-60 flex flex-col items-center justify-center text-zinc-500 p-6 text-center">
                      <Cpu className="w-10 h-10 mb-2 text-zinc-700" />
                      <p className="text-sm">No build photo uploaded yet</p>
                      <p className="text-xs text-zinc-600 mt-1">
                        Use "Upload Build Photo" above to generate a WebP
                        thumbnail
                      </p>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                    Hardware Configuration
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80">
                      <span className="text-xs text-zinc-500">Frame</span>
                      <p className="font-medium text-white mt-0.5">
                        {selectedDrone.frame_model}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80">
                      <span className="text-xs text-zinc-500">Motors</span>
                      <p className="font-medium text-white mt-0.5">
                        {selectedDrone.motor_specs}
                      </p>
                    </div>
                    {Object.entries(selectedDrone.extra_specs || {}).map(
                      ([key, val]) => (
                        <div
                          key={key}
                          className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80"
                        >
                          <span className="text-xs text-zinc-500">{key}</span>
                          <p className="font-medium text-white mt-0.5">
                            {String(val)}
                          </p>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ATTACHED TPU & EXTENSIONS */}
            {detailTab === "parts" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900/60 border border-zinc-800 p-4 rounded-2xl">
                  <div>
                    <h3 className="font-medium text-white">
                      Link Part from CAD & 3D Print Vault
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Attach existing TPU mounts, bumpers, or extension brackets
                      to {selectedDrone.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {availablePartsToAttach.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const pid = Number(e.target.value);
                          if (pid) void handleAttachPart(selectedDrone.id, pid);
                          e.target.value = "";
                        }}
                        className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200"
                      >
                        <option value="" disabled>
                          + Select vault part to attach...
                        </option>
                        {availablePartsToAttach.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({QUAL_META[p.qual_status].label})
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      onClick={() => setShowNewPart(true)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      New Vault Part
                    </button>
                  </div>
                </div>

                {attachedParts.length === 0 ? (
                  <div className="border border-dashed border-zinc-800 rounded-2xl p-10 text-center text-zinc-500">
                    No TPU or extension parts linked to this drone yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {attachedParts.map((part) => (
                      <div
                        key={part.id}
                        className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3"
                      >
                        <StlPreview
                          stlUrl={part.stl_urls[0]}
                          folderPath={part.folder}
                        />
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-semibold text-white">
                              {part.name}
                            </h4>
                            <span className="text-xs text-zinc-400">
                              {part.material}
                            </span>
                          </div>
                          <select
                            value={part.qual_status}
                            onChange={(e) =>
                              void handleQualChange(
                                part,
                                e.target.value as QualStatus
                              )
                            }
                            className={`text-xs px-2.5 py-1 rounded-lg border font-medium bg-zinc-950 ${
                              QUAL_META[part.qual_status].badge
                            }`}
                          >
                            <option value="dev">Development</option>
                            <option value="test">Test</option>
                            <option value="prod">Production Qualified</option>
                          </select>
                        </div>

                        <div className="flex gap-2 pt-1 mt-auto">
                          <button
                            onClick={() => void handleImportToExistingPart(part)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-emerald-500/40 text-xs text-zinc-300 flex items-center justify-center gap-1.5"
                          >
                            <Upload className="w-3.5 h-3.5 text-emerald-400" />
                            Import
                          </button>
                          <button
                            onClick={() => void handleOpenFinder(part)}
                            className="py-1.5 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-300 flex items-center justify-center gap-1.5"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                            Finder
                          </button>
                          <button
                            onClick={() => void handleOpenSlicer(part)}
                            className="py-1.5 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-emerald-500/40 text-xs text-zinc-300 flex items-center justify-center gap-1.5"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                            Slicer
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: BETAFLIGHT TUNING LOG */}
            {detailTab === "bf" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={(e) => void handleAddBfConfig(e)}
                  className="lg:col-span-5 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4 h-fit"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">
                      New Tuning Snapshot
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setBfForm((prev) => ({
                          ...prev,
                          raw_diff_text: SAMPLE_BF_DIFF,
                        }))
                      }
                      className="text-xs text-emerald-400 hover:underline"
                    >
                      Insert sample diff
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Firmware Version (optional — auto-detected from diff)
                    </label>
                    <input
                      value={bfForm.firmware_version}
                      onChange={(e) =>
                        setBfForm({
                          ...bfForm,
                          firmware_version: e.target.value,
                        })
                      }
                      placeholder="e.g. BF 4.5.1"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Paste Betaflight CLI{" "}
                      <code className="font-mono">diff all</code>
                    </label>
                    <textarea
                      rows={6}
                      value={bfForm.raw_diff_text}
                      onChange={(e) =>
                        setBfForm({ ...bfForm, raw_diff_text: e.target.value })
                      }
                      placeholder="# Betaflight / ... set p_roll = 48 ..."
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-emerald-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Flight Feel & Pilot Notes
                    </label>
                    <textarea
                      rows={3}
                      value={bfForm.flight_notes}
                      onChange={(e) =>
                        setBfForm({ ...bfForm, flight_notes: e.target.value })
                      }
                      placeholder="Propwash handling in split-S turns, motor temps, mid-throttle tracking..."
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition"
                  >
                    Save Tuning Snapshot
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-4">
                  {comparedPair && comparedPair[0] && comparedPair[1] && (
                    <div className="bg-zinc-900 border border-indigo-500/40 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                          <GitCompare className="w-4 h-4" />
                          Comparing Snapshots (
                          {comparedPair[0].firmware_version} vs{" "}
                          {comparedPair[1].firmware_version})
                        </span>
                        <button
                          onClick={() => setCompareIds([])}
                          className="text-xs text-zinc-400 hover:text-white"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                        <pre className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 overflow-x-auto max-h-56 text-zinc-300">
                          {comparedPair[0].raw_diff_text || "(No raw CLI diff)"}
                        </pre>
                        <pre className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 overflow-x-auto max-h-56 text-emerald-300">
                          {comparedPair[1].raw_diff_text || "(No raw CLI diff)"}
                        </pre>
                      </div>
                    </div>
                  )}

                  {bfConfigs.length === 0 ? (
                    <div className="border border-dashed border-zinc-800 rounded-2xl p-10 text-center text-zinc-500">
                      No Betaflight configs logged yet. Paste a CLI diff on the
                      left to extract PIDs automatically.
                    </div>
                  ) : (
                    bfConfigs.map((cfg) => {
                      const isSelected = compareIds.includes(cfg.id);
                      return (
                        <div
                          key={cfg.id}
                          className={`bg-zinc-900/60 border rounded-2xl p-5 space-y-3 ${
                            isSelected
                              ? "border-indigo-500/60"
                              : "border-zinc-800"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                {cfg.firmware_version}
                              </span>
                              <span className="text-xs text-zinc-500">
                                {new Date(cfg.created_at).toLocaleString()}
                              </span>
                            </div>
                            {bfConfigs.length >= 2 && (
                              <button
                                onClick={() => toggleCompare(cfg.id)}
                                className={`text-xs px-2.5 py-1 rounded-lg border flex items-center gap-1 ${
                                  isSelected
                                    ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                                    : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white"
                                }`}
                              >
                                <GitCompare className="w-3.5 h-3.5" />
                                {isSelected ? "Selected" : "Compare"}
                              </button>
                            )}
                          </div>

                          {/* Parsed PID Grid */}
                          <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                            {(["roll", "pitch", "yaw"] as const).map((axis) => {
                              const gains = cfg.pid_data?.[axis] || {};
                              return (
                                <div
                                  key={axis}
                                  className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-2.5"
                                >
                                  <span className="uppercase text-[10px] text-zinc-500 block">
                                    {axis}
                                  </span>
                                  <span className="text-zinc-200">
                                    P:{gains.p ?? "-"} I:{gains.i ?? "-"} D:
                                    {gains.d ?? "-"} F:{gains.f ?? "-"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {cfg.flight_notes && (
                            <p className="text-sm text-zinc-300 bg-zinc-950/60 border border-zinc-800/60 rounded-xl p-3">
                              {cfg.flight_notes}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        ) : nav === "hangar" ? (
          /* VIEW 2: THE HANGAR DASHBOARD */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-white">The Hangar</h1>
                <p className="text-sm text-zinc-400">
                  Track airframes, motor specs, TPU hardware, and Betaflight
                  tunes
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
                  {(["All", "Active", "Bench", "Retired"] as const).map(
                    (st) => (
                      <button
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-lg font-medium transition ${
                          statusFilter === st
                            ? "bg-zinc-800 text-white"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>

                <button
                  onClick={() => setShowNewDrone(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" />
                  New Build
                </button>
              </div>
            </div>

            {filteredDrones.length === 0 ? (
              <div className="border border-dashed border-zinc-800 rounded-2xl p-14 text-center space-y-3">
                <Cpu className="w-10 h-10 text-zinc-700 mx-auto" />
                <h3 className="text-lg font-semibold text-zinc-200">
                  Your Hangar is Empty
                </h3>
                <p className="text-sm text-zinc-500 max-w-md mx-auto">
                  Add your first quadcopter build to start tracking frame specs,
                  3D-printed TPU parts, and Betaflight PID snapshots.
                </p>
                <button
                  onClick={() => setShowNewDrone(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-sm inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Create First Build
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredDrones.map((drone) => (
                  <div
                    key={drone.id}
                    onClick={() => {
                      setSelectedDroneId(drone.id);
                      setDetailTab("specs");
                    }}
                    className="group cursor-pointer bg-zinc-900/60 border border-zinc-800 hover:border-emerald-500/40 rounded-2xl overflow-hidden transition flex flex-col"
                  >
                    <div className="h-44 bg-zinc-950 relative overflow-hidden border-b border-zinc-800/80">
                      {drone.thumbnail_rel_path ? (
                        <img
                          src={`${API_BASE}${drone.thumbnail_rel_path}`}
                          alt={drone.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-700">
                          <Cpu className="w-12 h-12" />
                        </div>
                      )}
                      <span
                        className={`absolute top-3 left-3 text-xs px-2.5 py-0.5 rounded-full border font-medium backdrop-blur-md ${
                          STATUS_BADGE[drone.status]
                        }`}
                      >
                        {drone.status}
                      </span>
                      {drone.latest_fw && (
                        <span className="absolute top-3 right-3 text-xs font-mono px-2 py-0.5 rounded-md bg-zinc-950/85 text-indigo-300 border border-indigo-500/30">
                          {drone.latest_fw}
                        </span>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-bold text-white group-hover:text-emerald-300 transition">
                          {drone.name}
                        </h3>
                        <p className="text-sm text-zinc-400 mt-1">
                          {drone.frame_model}
                        </p>
                        <p className="text-xs font-mono text-zinc-500 mt-0.5">
                          {drone.motor_specs}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80 text-xs text-zinc-400">
                        <span>{drone.part_ids.length} TPU / CAD parts</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteDrone(drone);
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Delete build"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* VIEW 3: CAD & 3D PRINT VAULT */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-white">
                  CAD & 3D Print Vault
                </h1>
                <p className="text-sm text-zinc-400">
                  Synced directly with{" "}
                  <code className="font-mono text-emerald-400">
                    ~/DroneCatalog/parts/&#123;part&#125;/&#123;dev|test|prod&#125;
                  </code>
                </p>
              </div>
              <button
                onClick={() => setShowNewPart(true)}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                New CAD / TPU Part
              </button>
            </div>

            {parts.length === 0 ? (
              <div className="border border-dashed border-zinc-800 rounded-2xl p-14 text-center space-y-3">
                <Box className="w-10 h-10 text-zinc-700 mx-auto" />
                <h3 className="text-lg font-semibold text-zinc-200">
                  No Parts in Vault Yet
                </h3>
                <p className="text-sm text-zinc-500 max-w-md mx-auto">
                  Create a part entry and pick your existing CAD or STL files on
                  your Mac to copy them into{" "}
                  <code className="font-mono">dev/</code>,{" "}
                  <code className="font-mono">test/</code>, or{" "}
                  <code className="font-mono">prod/</code>.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {parts.map((part) => (
                  <div
                    key={part.id}
                    className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-4"
                  >
                    <StlPreview
                      stlUrl={part.stl_urls[0]}
                      folderPath={part.folder}
                    />

                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-white">{part.name}</h3>
                        <span className="text-xs font-mono text-zinc-400">
                          {part.material}
                        </span>
                      </div>
                      <select
                        value={part.qual_status}
                        onChange={(e) =>
                          void handleQualChange(
                            part,
                            e.target.value as QualStatus
                          )
                        }
                        className={`text-xs px-2.5 py-1 rounded-lg border font-medium bg-zinc-950 ${
                          QUAL_META[part.qual_status].badge
                        }`}
                      >
                        <option value="dev">Development</option>
                        <option value="test">Test</option>
                        <option value="prod">Production Qualified</option>
                      </select>
                    </div>

                    <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-3 space-y-1.5">
                      <span className="text-[11px] font-mono text-zinc-500 block truncate">
                        {part.folder}
                      </span>
                      {part.files.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {part.files.map((fname) => (
                            <span
                              key={fname}
                              className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 text-emerald-300 border border-zinc-800"
                            >
                              {fname}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-600">
                          Click Import File below to choose a .stl / .3mf /
                          .step file from anywhere on your Mac.
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2 mt-auto">
                      <button
                        onClick={() => void handleImportToExistingPart(part)}
                        className="flex-1 py-2 px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-emerald-500/40 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5 text-emerald-400" />
                        Import File
                      </button>
                      <button
                        onClick={() => void handleOpenFinder(part)}
                        className="py-2 px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5"
                        title="Reveal in Finder"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                        Finder
                      </button>
                      <button
                        onClick={() => void handleOpenSlicer(part)}
                        className="py-2 px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-emerald-500/40 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5"
                        title="Open in Slicer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                        Slicer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL: NEW DRONE BUILD */}
      {showNewDrone && (
        <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateDrone(e)}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">New Drone Build</h2>
              <button
                type="button"
                onClick={() => setShowNewDrone(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Build Name *
              </label>
              <input
                required
                value={droneForm.name}
                onChange={(e) =>
                  setDroneForm({ ...droneForm, name: e.target.value })
                }
                placeholder='e.g. Apex 5" Freestyle'
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Frame *
                </label>
                <input
                  required
                  value={droneForm.frame_model}
                  onChange={(e) =>
                    setDroneForm({ ...droneForm, frame_model: e.target.value })
                  }
                  placeholder='ImpulseRC Apex 5"'
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Status
                </label>
                <select
                  value={droneForm.status}
                  onChange={(e) =>
                    setDroneForm({
                      ...droneForm,
                      status: e.target.value as BuildStatus,
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                >
                  <option value="Active">Active</option>
                  <option value="Bench">Bench</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Motor Specs *
              </label>
              <input
                required
                value={droneForm.motor_specs}
                onChange={(e) =>
                  setDroneForm({ ...droneForm, motor_specs: e.target.value })
                }
                placeholder="2207 1950KV (6S)"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  FC / ESC (Optional)
                </label>
                <input
                  value={droneForm.fc_esc}
                  onChange={(e) =>
                    setDroneForm({ ...droneForm, fc_esc: e.target.value })
                  }
                  placeholder="SpeedyBee F7 V3"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Video / VTX (Optional)
                </label>
                <input
                  value={droneForm.vtx}
                  onChange={(e) =>
                    setDroneForm({ ...droneForm, vtx: e.target.value })
                  }
                  placeholder="DJI O4 Pro"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm"
            >
              Create Build
            </button>
          </form>
        </div>
      )}

      {/* MODAL: NEW VAULT PART */}
      {showNewPart && (
        <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreatePart(e)}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                New CAD / 3D Print Part
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedSourceFiles([]);
                  setShowNewPart(false);
                }}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Part Name *
              </label>
              <input
                required
                value={partForm.name}
                onChange={(e) =>
                  setPartForm({ ...partForm, name: e.target.value })
                }
                placeholder="GoPro Hero 11 25° Mount"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Filament / Material
                </label>
                <input
                  value={partForm.material}
                  onChange={(e) =>
                    setPartForm({ ...partForm, material: e.target.value })
                  }
                  placeholder="Sainsmart TPU 95A"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Initial Stage
                </label>
                <select
                  value={partForm.qual_status}
                  onChange={(e) =>
                    setPartForm({
                      ...partForm,
                      qual_status: e.target.value as QualStatus,
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                >
                  <option value="dev">Development</option>
                  <option value="test">Test</option>
                  <option value="prod">Production Qualified</option>
                </select>
              </div>
            </div>

            {/* Suggested Vault Location + Native File Picker */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
                  App Vault Destination
                </span>
                <code className="text-xs font-mono text-emerald-400 break-all">
                  {suggestedTargetDir}/
                </code>
              </div>

              <button
                type="button"
                disabled={pickingFiles}
                onClick={() => void handlePickFilesForModal()}
                className="w-full py-2 px-3 rounded-xl bg-zinc-900 border border-zinc-700 hover:border-emerald-500/50 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <FolderOpen className="w-4 h-4 text-amber-400" />
                {pickingFiles
                  ? "Waiting for macOS Finder dialog..."
                  : "Choose CAD / STL File(s) on Mac..."}
              </button>

              {selectedSourceFiles.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                  {selectedSourceFiles.map((fullPath) => {
                    const lastSlash = fullPath.lastIndexOf("/");
                    const parentDir =
                      lastSlash >= 0 ? fullPath.slice(0, lastSlash) : "";
                    const fileName =
                      lastSlash >= 0 ? fullPath.slice(lastSlash + 1) : fullPath;
                    const alreadyInTarget = parentDir === suggestedTargetDir;

                    return (
                      <div
                        key={fullPath}
                        className="flex items-center justify-between gap-2 bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-zinc-200 truncate">
                            {fileName}
                          </p>
                          <p className="font-mono text-[10px] text-zinc-500 truncate">
                            {fullPath}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded border shrink-0 ${
                            alreadyInTarget
                              ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {alreadyInTarget ? "In folder" : "Will copy"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSourceFiles((prev) =>
                              prev.filter((p) => p !== fullPath)
                            )
                          }
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm"
            >
              {selectedSourceFiles.length > 0
                ? `Create Part & Sync ${selectedSourceFiles.length} File(s)`
                : "Create Part & Finder Folders"}
            </button>
          </form>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-zinc-900 border border-emerald-500/40 text-zinc-100 px-4 py-2.5 rounded-xl shadow-2xl text-sm flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}