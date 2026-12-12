import type { BtTraceNode, NodeKind, NodeStatus } from '../core';

interface PositionedNode {
  node: BtTraceNode;
  x: number;
  y: number;
  width: number;
  height: number;
  children: PositionedNode[];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusColors(status: NodeStatus): {
  stroke: string;
  fill: string;
  text: string;
  wire: string;
} {
  switch (status) {
    case 'running':
      return {
        stroke: '#22d3ee',
        fill: 'rgba(34, 211, 238, 0.18)',
        text: '#e0f9ff',
        wire: '#22d3ee',
      };
    case 'success':
      return {
        stroke: '#10b981',
        fill: 'rgba(16, 185, 129, 0.17)',
        text: '#d1fae5',
        wire: '#10b981',
      };
    case 'failure':
      return {
        stroke: '#f43f5e',
        fill: 'rgba(244, 63, 94, 0.14)',
        text: '#fecdd3',
        wire: 'rgba(244, 63, 94, 0.55)',
      };
    case 'idle':
      return {
        stroke: 'rgba(148, 163, 184, 0.24)',
        fill: 'rgba(15, 23, 42, 0.65)',
        text: '#64748b',
        wire: 'rgba(148, 163, 184, 0.18)',
      };
  }
}

function kindGlyph(kind: NodeKind): string {
  switch (kind) {
    case 'selector':
      return '?';
    case 'sequence':
      return '→';
    case 'condition':
      return '◇';
    case 'action':
      return '▶';
    case 'decorator':
      return '!';
  }
}

/**
 * Renders a crisp left-to-right horizontal SVG diagram of a live Behavior Tree trace.
 */
export function renderBehaviorTreeSvg(root: BtTraceNode): string {
  const colWidths = [126, 134, 146];
  const colX = [10, 158, 314];
  const rowGap = 28;
  const nodeH = 22;

  let leafRow = 0;

  function layout(node: BtTraceNode, depth: number): PositionedNode {
    const x = colX[Math.min(depth, colX.length - 1)] ?? 314;
    const width = colWidths[Math.min(depth, colWidths.length - 1)] ?? 140;

    if (node.children.length === 0) {
      const y = 14 + leafRow * rowGap;
      leafRow++;
      return { node, x, y, width, height: nodeH, children: [] };
    }

    const laidChildren = node.children.map((c) => layout(c, depth + 1));
    const firstY = laidChildren[0]!.y;
    const lastY = laidChildren[laidChildren.length - 1]!.y;
    const y = (firstY + lastY) / 2;

    return {
      node,
      x,
      y,
      width,
      height: nodeH,
      children: laidChildren,
    };
  }

  const tree = layout(root, 0);
  const svgWidth = 470;
  const svgHeight = Math.max(180, 18 + leafRow * rowGap);

  const wires: string[] = [];
  const boxes: string[] = [];

  function emit(p: PositionedNode): void {
    const c = statusColors(p.node.status);
    const glyph = kindGlyph(p.node.kind);
    const strokeWidth = p.node.status === 'running' ? 1.8 : 1.2;

    for (const child of p.children) {
      const cc = statusColors(child.node.status);
      const x1 = p.x + p.width;
      const y1 = p.y + p.height / 2;
      const x2 = child.x;
      const y2 = child.y + child.height / 2;
      const mx = (x1 + x2) / 2;
      const activeWire = child.node.status !== 'idle';

      wires.push(
        `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="${cc.wire}" stroke-width="${activeWire ? 1.8 : 1}" />`,
      );
      emit(child);
    }

    const label =
      p.node.label.length > 19 ? `${p.node.label.slice(0, 18)}…` : p.node.label;

    boxes.push(`
      <g transform="translate(${p.x}, ${p.y})">
        <rect width="${p.width}" height="${p.height}" rx="5" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${strokeWidth}" />
        <text x="7" y="14.5" fill="${c.stroke}" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700">${escapeXml(glyph)}</text>
        <text x="19" y="14.5" fill="${c.text}" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="500">${escapeXml(label)}</text>
      </g>
    `);
  }

  emit(tree);

  return `
    <svg viewBox="0 0 ${svgWidth} ${svgHeight}" width="100%" height="auto" role="img" aria-label="Live Behavior Tree">
      ${wires.join('')}
      ${boxes.join('')}
    </svg>
  `;
}
