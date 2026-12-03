"""Content-based exercise assessment; hiring labels are deliberately not inputs.

Difficulty describes the solution's reasoning burden. Stage describes the expected
independence/depth in this particular exercise, never a candidate's overall job level.
"""
RUBRIC = {
    'version': 1,
    'difficulty': {'Easy': 'One main concept; direct implementation and a small edge-case surface.', 'Medium': 'Several operations or nontrivial boundaries, state, grouping or date logic.', 'Hard': 'Interacting rules, complex state/graphs/context, correctness across adversarial cases or measured scale.'},
    'stage': {'1': 'Foundation practice; useful at junior level regardless of task difficulty.', '2': 'Independent delivery of a multi-step transformation or analytical result.', '3': 'Advanced correctness, system reasoning, auditability or ownership under interacting constraints.'},
    'note': 'Editorial assessment of the supplied task content. Source job titles are ignored. Difficulty and career stage are separate; no exercise proves a job title.'
}
NORTHBANK = {
 'T1': ('Hard',2,['sql-windows','data-quality'],'Canonical deduplication, reversal rules and six independent quality metrics must agree; a simple GROUP BY is insufficient.'),
 'T2': ('Hard',2,['sql-temporal'],'An as-of FX lookup must handle weekends, source precedence, duplicate loads and missing-rate prevention without multiplying rows.'),
 'T3': ('Hard',2,['sql-windows'],'Requires a deterministic running balance, first threshold breach and first subsequent recovery, including timestamp ties.'),
 'T4': ('Hard',3,['sql-temporal','data-quality'],'Must construct the expected account/month population, distinguish three exception classes and defend audit reconciliation against interacting ledger rules.'),
 'T5': ('Medium',2,['sql-windows'],'Requires cohort grain, distinct-customer activity and a dense month-offset grid that retains zero activity; no architecture decision is requested.'),
 'T6': ('Hard',2,['sql-windows','sql-temporal'],'Combines rulebook-defined net volume and FX conversion with dense ranking and country shares computed before top-N filtering.'),
 'T7': ('Hard',3,['sql-recursion'],'Requires terminating graph traversal on arbitrary corrupted parent graphs, subtree aggregation and distinguishing cycle members, descendants and orphan ancestry.'),
 'T8': ('Hard',3,['sql-recursion','sql-temporal'],'Constrained path enumeration must enforce amount/time bounds, prevent revisits and return only maximal chains, not every valid prefix.'),
 'T9': ('Hard',3,['sql-windows','sql-temporal'],'Changes grain from postings to attempts, then combines inclusive time windows with a second incident-grouping step; ledger canonicalization cannot be reused blindly.'),
 'T10': ('Medium',2,['sql-windows'],'Requires deduplicated active dates, gaps-and-islands grouping and deterministic tie resolution; the core pattern is bounded and well defined.')
}
BI = {
 'REPORT': ('Medium',2,['data-modeling'],'Requires independent selection of metrics and clear reporting across five datasets; the prompt does not require senior platform architecture.'),
 'CLEAN': ('Medium',2,['data-quality'],'Four source-specific cleaning rules and ambiguous instructions require documented assumptions and an audit trail.'),
 'BI1': ('Medium',2,['bi-dax'],'Orders and deliveries must use different date contexts against the same calendar without losing either count.'),
 'BI2': ('Hard',2,['bi-dax'],'Three loan measures use request-date and disbursement-date contexts; active/inactive relationship mistakes can silently change totals.'),
 'BI3': ('Hard',2,['bi-dax'],'Combines row durations, monthly average/median and a median constant across the selected period; filter removal must preserve the intended selection.'),
 'BI4': ('Medium',2,['bi-dax'],'Requires a numeric parameter and a duration-threshold measure with consistent hour units and month filtering.'),
 'BI5': ('Easy',1,['bi-basics'],'A direct bucketing transformation with explicit ordering; the missing age-50 boundary must be clarified rather than guessed silently.'),
 'BI6': ('Hard',2,['bi-dax','sql-temporal'],'Requires date/currency conversion, completed-status filtering and both selection-sensitive and fixed rankings while preserving bucket sort order.'),
 'BI7': ('Hard',2,['bi-dax'],'A bounded Top-N parameter must select buckets using the same amount measure and remain correct under filter context.'),
 'BI8': ('Medium',2,['bi-dax'],'Requires lifetime first-request logic and month-based repeat segmentation, with a clear policy for tied first requests.')
}

def classify(set_id, question):
    qid = question['id']
    if set_id == 'northbank-stage1':
        difficulty,stage,skills,reason = NORTHBANK[qid]
    elif set_id == 'telegram-banking-bi':
        difficulty,stage,skills,reason = BI[qid]
    elif set_id == 'telegram-sql':
        difficulty,stage,skills,reason = {
          'D1':('Medium',1,['sql-basics'],'Normalizes the two team columns into one participation grain, then derives wins and losses without undercounting either side.'),
          'D2':('Easy',1,['sql-basics'],'One self-join and salary comparison; missing managers and the output grain are the main checks.'),
          'D3':('Medium',2,['sql-windows'],'Separates first activity from repeated activity and requires an explicit distinction between order counts and customer counts.'),
          'D4':('Medium',2,['sql-windows'],'Independent visit, floor and distinct-resource aggregations must be combined while retaining tied top floors.')
        }[qid]
    else:
        n=int(qid[1:]); difficulty='Easy';stage=1;skills=['python-core']
        reason='Direct Python foundation exercise using a small number of language features; the source title does not determine this assessment.'
        if set_id == 'telegram-python-basics' and n in [5,16,17,19]:
            reason='Foundation control flow or string reasoning with boundary cases. State your assumptions for zero, leap-year rules or string normalization as applicable.'
            if n==17:difficulty='Medium'
        if set_id == 'telegram-python-lists' and n in [9,10,11,14,15]:
            difficulty='Medium'
            reason={9:'Two-dimensional indexing must preserve the matrix shape; this is foundation algorithm practice, not senior design.',10:'Flattening requires a clear nesting-depth contract and correct ordering. Arbitrary recursive depth is an optional extension, not assumed from the prompt.',11:'Removing several original indices can shift later positions; mutation order must preserve the intended elements.',14:'Rotation requires a direction and a policy for large offsets and empty lists.',15:'Intersection requires explicit ordering/duplicate semantics and a considered choice of set membership versus repeated scans.'}[n]
        if set_id == 'telegram-python-tuples' and n==12:
            reason='Tests hashable tuple keys and the limits of immutability; a tuple containing an unhashable member is a useful boundary check.'
        if set_id == 'telegram-control-flow' and n==14:
            difficulty='Medium';reason='Prime testing needs correct treatment of 0, 1, negatives and divisor boundaries; an efficiency discussion is useful but does not make it a senior exercise.'
    question.update(difficulty=difficulty, careerStage=stage, skills=skills,
                    classification={'version':1,'reason':reason,'basis':'Task content, not source job title'})
    return question
