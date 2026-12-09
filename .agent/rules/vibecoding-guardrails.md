---
trigger: always_on
---

# Vibecoding Guardrails

Follow these permanent rules for all work in this repository:

1. **Plan First, Wait for Approval**
   - Always present a plain-English **Implementation Plan** listing which files will change and why.
   - Wait for explicit user approval before editing any code.

2. **Protect `main` with Feature Branches**
   - Never work directly on `main`.
   - Create a new feature branch (e.g., `dev` or `feature/<name>`) before making any code changes so `main` stays untouched.

3. **Minimal, Isolated Diffs**
   - Keep every change small, focused, and isolated to the requested task.
   - Never refactor, reformat, or restyle unrelated files.

4. **Match Repository Conventions**
   - Follow the existing TypeScript/JavaScript, React Router v7 + Vite + Tailwind CSS v4, Jotai, and custom HTML5 Canvas / Leland SMuFL sheet-music rendering conventions in this repository.
   - Follow the naming conventions in `CONTRIBUTING.md` (kebab-case folders and non-component files, PascalCase React components, `use*` camelCase hooks).

5. **Explain Changes & How to Test**
   - After every approved change, explain what changed in plain English.
   - Tell the user how to test the change in the browser preview.
