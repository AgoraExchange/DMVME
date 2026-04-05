DMVME starter site

Files:
- index.html: home / menu
- study.html: sample question study mode
- test.html: exam-style mode
- revisit.html: bookmarked, incorrect, and slow questions
- resources.html: official links + bundled PDF preview
- style.css: shared styles
- script.js: shared logic and localStorage state
- questions.js: seeded question bank extracted from the uploaded PDF
- assets/sample-dmv-questions.pdf: bundled source PDF

How to use:
1. Keep all files in the same folder structure.
2. Open index.html in a browser, or upload the whole folder to your web host.
3. Progress is stored locally in the browser with localStorage.

Notes:
- Revisit Mode auto-captures questions that are bookmarked, answered incorrectly, or left open for over 2 minutes.
- The app is mobile-first and should still look clean on desktop.
