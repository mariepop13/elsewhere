import type { ExplicitRelationshipCommand } from './relationshipEventAdapter';
import { metrics, relationshipId, type RelationshipView, type VisibleEvent } from './relationshipLedger';

/** Compare access-filtered views from the same perspective, without reading the raw ledger. */
export function relationshipProgress(
    before: RelationshipView,
    after: RelationshipView,
    command: ExplicitRelationshipCommand,
): VisibleEvent['effects'] {
    const id = relationshipId(command.relation);
    if (relationshipId(before.relation) !== id || relationshipId(after.relation) !== id ||
        command.relation.subject.kind !== 'persona' || command.relation.other.kind !== 'character') {
        throw new Error('The relationship changed. Review the interaction again.');
    }
    if (command.scope === 'public' && [before, after].some(view => view.events.some(event => event.scope !== 'public'))) {
        throw new Error('Use the public perspective for a public interaction.');
    }
    const effects: VisibleEvent['effects'] = {};
    for (const metric of metrics) {
        if (command.values?.[metric] === undefined) continue;
        const current = before.scores[metric];
        const next = after.scores[metric];
        if (next === null || (current === null) !== (command.actionType === 'relationship.initialized')) {
            throw new Error('The starting score changed. Review the interaction again.');
        }
        effects[metric] = { before: current, after: next };
    }
    return effects;
}
