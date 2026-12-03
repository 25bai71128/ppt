#!/bin/bash
# search_repo.sh - Search codebase with best available tool
#
# Usage: ./scripts/search_repo.sh <pattern> [path] [options]
#
# Examples:
#   ./scripts/search_repo.sh "TODO"
#   ./scripts/search_repo.sh "function.*login" src/
#   ./scripts/search_repo.sh "error" --type ts

set -e

PATTERN="${1:-}"
if [[ $# -gt 0 ]]; then
    shift
fi

SEARCH_PATH="."
if [[ $# -gt 0 && "$1" != -* ]]; then
    SEARCH_PATH="$1"
    shift
fi
EXTRA_ARGS=("$@")

if [[ -z "$PATTERN" ]]; then
    echo "Usage: search_repo.sh <pattern> [path] [options]"
    echo ""
    echo "Examples:"
    echo "  ./scripts/search_repo.sh 'TODO'"
    echo "  ./scripts/search_repo.sh 'login' src/"
    echo "  ./scripts/search_repo.sh 'error' . --type ts"
    exit 1
fi

# Try ripgrep first (fastest)
if command -v rg &> /dev/null; then
    echo "# Using ripgrep" >&2
    RG_ARGS=()
    index=0
    while [[ $index -lt ${#EXTRA_ARGS[@]} ]]; do
        if [[ "${EXTRA_ARGS[$index]}" == "--type" &&
              $((index + 1)) -lt ${#EXTRA_ARGS[@]} &&
              "${EXTRA_ARGS[$((index + 1))]}" == "rs" ]]; then
            RG_ARGS+=("--type" "rust")
            index=$((index + 2))
        else
            RG_ARGS+=("${EXTRA_ARGS[$index]}")
            index=$((index + 1))
        fi
    done
    if rg --color=always "${RG_ARGS[@]}" -e "$PATTERN" -- "$SEARCH_PATH"; then
        exit 0
    else
        status=$?
        if [[ $status -eq 1 ]]; then
            echo "No matches found for: $PATTERN"
            exit 0
        fi
        exit "$status"
    fi
fi

# Fall back to grep
echo "# Using grep (install ripgrep for better performance)" >&2

# The fallback uses POSIX extended regular expressions, not PCRE2. Do not rely on
# lookarounds, named groups, or PCRE escapes such as \d and \w.
# Convert common rg options to grep options
GREP_ARGS=(-E)
while [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; do
    arg="${EXTRA_ARGS[0]}"
    EXTRA_ARGS=("${EXTRA_ARGS[@]:1}")
    case "$arg" in
        --type)
            type="${EXTRA_ARGS[0]:-}"
            if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
                EXTRA_ARGS=("${EXTRA_ARGS[@]:1}")
            fi
            case "$type" in
                ts) extensions=("ts" "tsx" "cts" "mts") ;;
                js) extensions=("js" "jsx" "cjs" "mjs" "vue") ;;
                py) extensions=("py" "pyi") ;;
                go) extensions=("go") ;;
                rs|rust) extensions=("rs") ;;
                md|markdown) extensions=("markdown" "md" "mdown" "mdwn" "mdx" "mkd" "mkdn") ;;
                *)
                    echo "Unsupported --type value for grep fallback: $type" >&2
                    exit 2
                    ;;
            esac
            for ext in "${extensions[@]}"; do
                GREP_ARGS+=("--include=*.${ext}")
            done
            ;;
        --glob)
            glob="${EXTRA_ARGS[0]:-}"
            if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
                EXTRA_ARGS=("${EXTRA_ARGS[@]:1}")
            fi
            if [[ "$glob" == !* ]]; then
                GREP_ARGS+=("--exclude=${glob:1}")
            else
                GREP_ARGS+=("--include=${glob}")
            fi
            ;;
        *)
            GREP_ARGS+=("$arg")
            ;;
    esac
done

if grep -rnE --color=always "${GREP_ARGS[@]}" -e "$PATTERN" -- "$SEARCH_PATH"; then
    exit 0
else
    status=$?
    if [[ $status -eq 1 ]]; then
    echo "No matches found for: $PATTERN"
    exit 0
    fi
    exit "$status"
fi
