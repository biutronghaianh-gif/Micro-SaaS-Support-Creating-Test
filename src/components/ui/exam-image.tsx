"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getImage, onImagesAdded } from "@/lib/exam/images";

// undefined là đang tải, null là không còn hình.
const urls = new Map<string, string | null>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

async function load(id: string) {
  if (urls.get(id) || loading.has(id)) return;
  loading.add(id);
  const blob = await getImage(id);
  loading.delete(id);
  urls.set(id, blob && URL.createObjectURL(blob));
  notify();
}

// Hình tìm không thấy trước đó có thể vừa được thêm vào.
onImagesAdded(() => {
  for (const [id, url] of urls) if (url === null) void load(id);
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function ExamImage({ id, width, height }: { id: string; width: number; height: number }) {
  const url = useSyncExternalStore(subscribe, () => urls.get(id), () => undefined);
  useEffect(() => void load(id), [id]);
  if (url === null) {
    return (
      <span className="border-warn-500 bg-warn-50 text-warn-800 inline-block border px-2 py-1 text-xs">
        Không tìm thấy hình, hãy tải lại file đề
      </span>
    );
  }
  const style = { width, aspectRatio: `${width} / ${height}` };
  if (url === undefined) return <span className="bg-line inline-block max-w-full" style={style} />;
  // Hình là blob trong máy nên next/image không tối ưu được.
  return <img src={url} alt="Hình trong đề" className="inline-block max-w-full align-middle" style={style} />;
}
