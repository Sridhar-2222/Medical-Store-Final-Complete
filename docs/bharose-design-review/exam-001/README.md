# Bharose AI · Examination 001 (universal entry): screen designs

Status: design pictures only (Product Design & Quality Review lane). Nothing here is built, deployed or applied to the database.
Owner approval of the proposals is still pending.

## Contents
- `examination-001.html`: the 10 entry stages, each with the live screens (bot v103, app main 4a595f1, read from code) beside the proposed design, plus approved roles missing from the registry.
- `examination-001-continued.html`: answers to the owner's 20 follow-up questions (ten options, five sections, returning users, forwards, అందరికీ page, registration points, privacy, PIN recovery, link vs session, landing page, return to menu, role-to-entry map for 43 roles).
- `png/`: every phone mockup as its own picture at 2x (101 files). Names: `e001-<stage>-NN.png` (Examination 001), `e001c-<question>-NN.png` (continued).

## How to read the labels
- ● live: what the live bot or app does today, read from source.
- ◆ proposed: a design for approval.
- ▲ conflict with an approved rule. ○ not built.

## Source
Both pages are self-contained HTML (fonts from Google Fonts). Open in any browser. To re-export pictures, screenshot each `.cell` element with Playwright at deviceScaleFactor 2.

## Corrections made in the continued examination
1. A WhatsApp list message only allows a text header, so the first Hi is a text header plus the list; picture cards appear only on later replies.
2. Emergency numbers are printed in the first message text; row 10 is now "అందరికీ · అన్ని సేవలు".
