import type { BtTraceNode, NodeKind, NodeStatus } from './types';

export interface BtEvalRuntime<TCtx> {
  ctx: TCtx;
  statuses: Map<string, NodeStatus>;
}

export abstract class BtNode<TCtx> {
  public readonly id: string;
  public readonly label: string;
  public readonly kind: NodeKind;

  constructor(id: string, label: string, kind: NodeKind) {
    this.id = id;
    this.label = label;
    this.kind = kind;
  }

  protected abstract execute(runtime: BtEvalRuntime<TCtx>): NodeStatus;

  public tick(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    const status = this.execute(runtime);
    runtime.statuses.set(this.id, status);
    return status;
  }

  public abstract toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode;
}

/**
 * Fallback / Selector: evaluates children left-to-right until one succeeds or is running.
 */
export class SelectorNode<TCtx> extends BtNode<TCtx> {
  public readonly children: BtNode<TCtx>[];

  constructor(id: string, label: string, children: BtNode<TCtx>[]) {
    super(id, label, 'selector');
    this.children = children;
  }

  protected execute(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    for (const child of this.children) {
      const status = child.tick(runtime);
      if (status === 'success' || status === 'running') {
        return status;
      }
    }
    return 'failure';
  }

  public toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode {
    return {
      id: this.id,
      label: this.label,
      kind: this.kind,
      status: statuses.get(this.id) ?? 'idle',
      children: this.children.map((c) => c.toTrace(statuses)),
    };
  }
}

/**
 * Sequence: evaluates children left-to-right until one fails or is running.
 */
export class SequenceNode<TCtx> extends BtNode<TCtx> {
  public readonly children: BtNode<TCtx>[];

  constructor(id: string, label: string, children: BtNode<TCtx>[]) {
    super(id, label, 'sequence');
    this.children = children;
  }

  protected execute(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    for (const child of this.children) {
      const status = child.tick(runtime);
      if (status === 'failure' || status === 'running') {
        return status;
      }
    }
    return 'success';
  }

  public toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode {
    return {
      id: this.id,
      label: this.label,
      kind: this.kind,
      status: statuses.get(this.id) ?? 'idle',
      children: this.children.map((c) => c.toTrace(statuses)),
    };
  }
}

/**
 * Leaf condition check returning 'success' when predicate is true, else 'failure'.
 */
export class ConditionNode<TCtx> extends BtNode<TCtx> {
  private readonly predicate: (ctx: TCtx) => boolean;

  constructor(id: string, label: string, predicate: (ctx: TCtx) => boolean) {
    super(id, label, 'condition');
    this.predicate = predicate;
  }

  protected execute(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    return this.predicate(runtime.ctx) ? 'success' : 'failure';
  }

  public toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode {
    return {
      id: this.id,
      label: this.label,
      kind: this.kind,
      status: statuses.get(this.id) ?? 'idle',
      children: [],
    };
  }
}

/**
 * Leaf action returning 'running', 'success', or 'failure'.
 */
export class ActionNode<TCtx> extends BtNode<TCtx> {
  private readonly fn: (ctx: TCtx) => NodeStatus;

  constructor(id: string, label: string, fn: (ctx: TCtx) => NodeStatus) {
    super(id, label, 'action');
    this.fn = fn;
  }

  protected execute(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    return this.fn(runtime.ctx);
  }

  public toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode {
    return {
      id: this.id,
      label: this.label,
      kind: this.kind,
      status: statuses.get(this.id) ?? 'idle',
      children: [],
    };
  }
}

/**
 * Decorator that inverts 'success' <-> 'failure' while preserving 'running'.
 */
export class InverterNode<TCtx> extends BtNode<TCtx> {
  public readonly child: BtNode<TCtx>;

  constructor(id: string, label: string, child: BtNode<TCtx>) {
    super(id, label, 'decorator');
    this.child = child;
  }

  protected execute(runtime: BtEvalRuntime<TCtx>): NodeStatus {
    const res = this.child.tick(runtime);
    if (res === 'success') return 'failure';
    if (res === 'failure') return 'success';
    return res;
  }

  public toTrace(statuses: ReadonlyMap<string, NodeStatus>): BtTraceNode {
    return {
      id: this.id,
      label: this.label,
      kind: this.kind,
      status: statuses.get(this.id) ?? 'idle',
      children: [this.child.toTrace(statuses)],
    };
  }
}

/**
 * Evaluates a Behavior Tree root and captures a complete node-status trace snapshot.
 */
export function evaluateBehaviorTree<TCtx>(
  root: BtNode<TCtx>,
  ctx: TCtx,
): { status: NodeStatus; trace: BtTraceNode } {
  const statuses = new Map<string, NodeStatus>();
  const status = root.tick({ ctx, statuses });
  return {
    status,
    trace: root.toTrace(statuses),
  };
}
