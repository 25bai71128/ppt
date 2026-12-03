#!/bin/bash
# GSD Workflow Validation Script
# Validates all workflow files for required structure

error_count=0
warning_count=0
workflows_checked=0

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo " GSD ► VALIDATING WORKFLOWS"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

for file in .agent/workflows/*.md; do
    ((workflows_checked++))
    filename=$(basename "$file")
    has_errors=false
    
    content=$(tr -d '\r' < "$file")
    frontmatter=$(printf '%s\n' "$content" | awk '
        NR == 1 && $0 == "---" { inside = 1; next }
        inside && $0 == "---" { closed = 1; exit }
        inside { print }
        END { if (!closed) exit 1 }
    ') || {
        echo "❌ $filename: Missing or unterminated frontmatter"
        ((error_count++))
        has_errors=true
        frontmatter=""
    }
    
    # Check for description
    if ! printf '%s\n' "$frontmatter" | grep -q "^description:"; then
        echo "❌ $filename: Missing description in frontmatter"
        ((error_count++))
        has_errors=true
    fi
    
    # Check for process tags (optional but recommended)
    if ! grep -q "<process>" "$file"; then
        echo "⚠️  $filename: Missing <process> tag"
        ((warning_count++))
    fi
    
    if [ "$has_errors" = false ]; then
        echo "✅ $filename"
    fi
done

echo ""
echo "───────────────────────────────────────────────────────"
echo ""
echo "Workflows checked: $workflows_checked"
echo "Errors: $error_count"
echo "Warnings: $warning_count"
echo ""

if [ $error_count -eq 0 ]; then
    echo "✅ All workflows valid!"
    exit 0
else
    echo "❌ Validation failed"
    exit 1
fi
