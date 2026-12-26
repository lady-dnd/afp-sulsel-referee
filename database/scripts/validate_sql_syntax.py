from pathlib import Path
import sys

from pglast import parse_sql


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SQL_DIRECTORIES = (
    REPOSITORY_ROOT / "database" / "migrations",
    REPOSITORY_ROOT / "database" / "scripts",
    REPOSITORY_ROOT / "supabase" / "migrations",
    REPOSITORY_ROOT / "supabase" / "tests",
)


def main() -> int:
    sql_files = sorted(path for directory in SQL_DIRECTORIES for path in directory.glob("*.sql"))
    if not sql_files:
        print("No SQL files found to validate.", file=sys.stderr)
        return 1

    failures = 0
    for sql_file in sql_files:
        try:
            parse_sql(sql_file.read_text(encoding="utf-8"))
        except Exception as error:
            failures += 1
            print(f"FAIL {sql_file.relative_to(REPOSITORY_ROOT)}: {error}", file=sys.stderr)
        else:
            print(f"PASS {sql_file.relative_to(REPOSITORY_ROOT)}")

    print(f"Parsed {len(sql_files) - failures}/{len(sql_files)} SQL files.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())