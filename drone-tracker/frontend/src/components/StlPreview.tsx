import { Suspense } from "react";
import { Canvas, useLoader } from "@react-three/fiber";
import { Center, OrbitControls, Stage } from "@react-three/drei";
import { STLLoader } from "three-stdlib";
import { Box } from "lucide-react";
import { API_BASE } from "../api";

function StlMesh({ url }: { url: string }) {
  const geometry = useLoader(STLLoader, url);
  return (
    <Center>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color="#10b981" roughness={0.35} metalness={0.2} />
      </mesh>
    </Center>
  );
}

export function StlPreview({
  stlUrl,
  folderPath,
}: {
  stlUrl?: string;
  folderPath: string;
}) {
  if (!stlUrl) {
    return (
      <div className="h-44 w-full rounded-xl bg-zinc-950/80 border border-dashed border-zinc-800 flex flex-col items-center justify-center p-4 text-center">
        <Box className="w-7 h-7 text-zinc-600 mb-2" />
        <p className="text-xs text-zinc-400 font-medium">No .stl in stage folder yet</p>
        <p className="text-[11px] text-zinc-600 font-mono mt-1 break-all line-clamp-2">
          {folderPath}
        </p>
      </div>
    );
  }

  return (
    <div className="h-44 w-full rounded-xl bg-zinc-950 border border-zinc-800/90 overflow-hidden relative group">
      <Canvas shadows camera={{ position: [45, 35, 45], fov: 40 }}>
        <Suspense fallback={null}>
          <Stage environment="city" intensity={0.55}>
            <StlMesh url={`${API_BASE}${stlUrl}`} />
          </Stage>
        </Suspense>
        <OrbitControls makeDefault autoRotate autoRotateSpeed={1.4} />
      </Canvas>
      <span className="absolute bottom-2 right-2 text-[10px] font-mono bg-zinc-900/80 text-emerald-400 px-2 py-0.5 rounded border border-zinc-800 pointer-events-none">
        3D STL • Drag to rotate
      </span>
    </div>
  );
}