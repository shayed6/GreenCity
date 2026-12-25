import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TreeItem, TreeStage } from '../types';

const STAGE_EMOJI: Record<TreeStage, string> = {
  seed: '🌰',
  sprout: '🌱',
  sapling: '🌿',
  mature: '🌳',
};

interface Props {
  selectedLat: number;
  selectedLng: number;
  onPick: (lat: number, lng: number) => void;
  trees: TreeItem[];
  focusTreeId?: string | null;
}

function buildTreePopupNode(tree: TreeItem): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'gc-map-popup';

  const title = document.createElement('strong');
  title.textContent = `${STAGE_EMOJI[tree.stage] || '🌱'} ${tree.name}`;
  wrap.appendChild(title);

  const loc = document.createElement('div');
  loc.textContent = tree.location;
  wrap.appendChild(loc);

  const meta = document.createElement('small');
  const statusBn =
    tree.status === 'harvested'
      ? 'Harvest সম্পন্ন'
      : tree.status === 'mature'
        ? 'Harvest-এর জন্য প্রস্তুত'
        : `${tree.stageLabelBn} • ${tree.growthPct}%`;
  meta.textContent = `${statusBn}${tree.isRealPlanted ? ' • আসল গাছ রোপিত' : ''}`;
  wrap.appendChild(meta);

  return wrap;
}

export function WorldTreeMap({ selectedLat, selectedLng, onPick, trees, focusTreeId }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pickMarkerRef = useRef<L.Marker | null>(null);
  const treeLayerRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [selectedLat, selectedLng],
      zoom: 4,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const pickIcon = L.divIcon({
      className: 'gc-pick-pin-wrap',
      html: '<div class="gc-pick-pin">📍</div>',
      iconSize: [34, 34],
      iconAnchor: [17, 30],
    });

    const pickMarker = L.marker([selectedLat, selectedLng], { icon: pickIcon }).addTo(map);
    const treeLayer = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const wrappedLng = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
      const lat = Math.max(-85, Math.min(85, Math.round(e.latlng.lat * 10000) / 10000));
      const lng = Math.round(wrappedLng * 10000) / 10000;
      onPickRef.current(lat, lng);
    });

    mapRef.current = map;
    pickMarkerRef.current = pickMarker;
    treeLayerRef.current = treeLayer;

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 160);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      pickMarkerRef.current = null;
      treeLayerRef.current = null;
    };
    // Initialize map once; prop updates are synced by dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const marker = pickMarkerRef.current;
    const map = mapRef.current;
    if (!marker || !map) return;
    marker.setLatLng([selectedLat, selectedLng]);
  }, [selectedLat, selectedLng]);

  useEffect(() => {
    const layer = treeLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    for (const t of trees) {
      if (typeof t.lat !== 'number' || typeof t.lng !== 'number') continue;
      const pin = document.createElement('div');
      pin.className = `gc-tree-pin stage-${t.stage}${t.isRealPlanted ? ' is-real' : ''}`;
      pin.textContent = STAGE_EMOJI[t.stage] || '🌱';

      const icon = L.divIcon({
        className: 'gc-tree-pin-wrap',
        html: pin,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([t.lat, t.lng], { icon });
      marker.bindPopup(buildTreePopupNode(t));
      marker.addTo(layer);

      if (focusTreeId && t.id === focusTreeId) {
        map.flyTo([t.lat, t.lng], Math.max(map.getZoom(), 6), { duration: 0.6 });
        marker.openPopup();
      }
    }
  }, [trees, focusTreeId]);

  return (
    <div className="world-map-box">
      <div ref={containerRef} className="world-map-canvas" aria-label="বিশ্ব ম্যাপ — গাছ রোপণের স্থান নির্বাচন" />
      <div className="world-map-hint">
        <span>ম্যাপে ট্যাপ বা ক্লিক করে গাছ লাগানোর জায়গা বাছুন</span>
        <b>{selectedLat.toFixed(4)}°, {selectedLng.toFixed(4)}°</b>
      </div>
    </div>
  );
}
