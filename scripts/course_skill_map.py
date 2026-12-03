"""Editorial mappings from reviewed Part 1 transcripts to useful engineering skills.
Part 1 does not teach full generator protocols, context managers, async I/O or PySpark;
those skills retain their specialist resources rather than claiming false coverage.
"""
EXTRA_SKILLS=[
 ('python-memory','References, identity and mutability','Python',1,'','Avoid shared-state bugs when transforming records.','Explain assignment, identity versus equality, and a tuple containing mutable objects.','Write tests that expose aliasing in nested records, then implement a transformation that leaves the input unchanged.','tutorial/datastructures.html'),
 ('python-parameters','Function signatures, unpacking and safe defaults','Advanced Python',2,'python-core','Design reusable ETL functions without hidden mutable state.','Explain positional, keyword-only and variadic parameters; when are defaults evaluated?','Build a typed batch-transform function with a keyword-only limit and a fresh per-call error list; test repeated calls.','tutorial/controlflow.html#more-on-defining-functions'),
 ('python-functional','First-class functions, sorting and partial application','Advanced Python',2,'python-core','Compose reusable parsers, validators and sort keys.','Compare a key function, lambda, partial and a higher-order function.','Build a configurable record validation pipeline and a deterministic sort by timestamp and id.','library/functools.html'),
 ('python-closures','Scopes, nonlocal state and closures','Advanced Python',2,'python-parameters python-functional','Understand captured state in callbacks and transformation factories.','Why do functions created in a loop often use the same final value?','Build per-source counters using closures. Test independent instances and fix a late-binding callback bug.','tutorial/classes.html#python-scopes-and-namespaces'),
 ('python-decorators','Decorators, wrappers and decorator factories','Advanced Python',2,'python-closures','Add timing, structured logging and reusable instrumentation to pipeline functions.','How do you preserve metadata and parameterize a decorator?','Write a timing decorator with functools.wraps and configurable logging. Preserve return values and propagate exceptions.','library/functools.html#functools.wraps'),
 ('python-numeric','Floating-point accuracy, Decimal and financial data','Python',2,'python-core','Prevent rounding and representation errors in payments and aggregations.','Why does 0.1 + 0.2 differ from 0.3? How does Decimal construction affect results?','Compare float and Decimal totals for payment records and define explicit rounding rules.','library/decimal.html'),
 ('python-packages','Modules, imports and package design','Advanced Python',2,'python-core','Ship reusable pipeline code with clear import boundaries.','Explain module caching, __main__, imports and package initialization.','Split an ingestion script into a package with parsers, transforms and a CLI entry point; test imports from a clean environment.','tutorial/modules.html'),
 ('python-records','Tuples, named tuples and record contracts','Python',2,'python-core','Represent structured results without fragile positional indexing.','When is a named tuple useful, and what does shallow immutability mean?','Return a validated ingestion summary as a named tuple and compare its contract with a dictionary.','library/collections.html#collections.namedtuple')
]
LESSON_MAP={
 'python-core':[63,66,75,105],
 'python-memory':[84,105,109,113,117],
 'python-parameters':[244,250,262,268,274,287,291,540],
 'python-functional':[303,309,325,337],
 'python-closures':[352,358,364,367,370],
 'python-decorators':[376,379,382,385,388,391,394],
 'python-numeric':[160,166,178,184,190,196],
 'python-packages':[446,449,455,464,470,479,482],
 'python-records':[413,419,425,437,440],
}

def enrich(skills,lessons):
    by_id={s['id']:s for s in skills}
    for key,ids in LESSON_MAP.items():
        skill=by_id[key]
        skill['lessonIds']=['p1-'+str(n) for n in ids]
        skill['lessonVideos']={l['id']:l['videoId'] for l in lessons if l['id'] in skill['lessonIds']}
        skill['resources']=[r for r in skill['resources'] if r['url']!='/']
        skill['courseNote']='Selected lessons from your supplied Python Deep Dive Part 1 materials.'
    for lesson in lessons:
        lesson['skills']=[key for key,ids in LESSON_MAP.items() if lesson['id'] in ['p1-'+str(n) for n in ids]]
    for skill in skills:
        skill['resources']=[r for r in skill['resources'] if r['url']!='/']
        if skill['area']=='Advanced Python' and not skill.get('lessonIds'):
            skill['courseNote']='Part 1 is useful background; this specific topic uses the linked specialist resource.'
