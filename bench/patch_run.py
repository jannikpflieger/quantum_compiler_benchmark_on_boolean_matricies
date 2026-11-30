"""Replace the results of some compilers in a published run with the results of a partial re-run.
Usage: python -m bench.patch_run <shard dir> <run_id> <source description>

All records of the compilers found in the shard files replace that compiler's records of the
main study in results/runs/<run_id>/. run.json records what was replaced and why."""
import datetime
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    src, run_id, why = sys.argv[1], sys.argv[2], sys.argv[3]
    dest = os.path.join(HERE, "results", "runs", run_id)
    new = []
    for path in sorted(glob.glob(os.path.join(src, "**", "*.jsonl"), recursive=True)):
        with open(path) as f:
            new += [json.loads(line) for line in f if line.strip()]
    comps = sorted({r["compiler"] for r in new})
    if not comps:
        raise SystemExit("no records found")
    with open(os.path.join(dest, "results.jsonl")) as f:
        old = [json.loads(line) for line in f if line.strip()]
    keep = [r for r in old if not (r["compiler"] in comps and r.get("study", "main") == "main")]
    recs = keep + new
    with open(os.path.join(dest, "results.jsonl"), "w") as f:
        for r in recs:
            f.write(json.dumps(r) + "\n")
    with open(os.path.join(dest, "run.json")) as f:
        meta = json.load(f)
    meta["jobs"] = len(recs)
    meta.setdefault("patches", []).append({"compilers": comps, "jobs": len(new), "replaced": len(old) - len(keep),
                                           "date": datetime.date.today().isoformat(), "why": why})
    with open(os.path.join(dest, "run.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print(f"{run_id}: replaced {len(old) - len(keep)} records of {comps} with {len(new)}")


if __name__ == "__main__":
    main()
