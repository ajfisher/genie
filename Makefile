# Run each stage serially. Keep previews in the foreground for Ctrl+C.
.NOTPARALLEL:
.PHONY: help demo queue watch test package-check check browser install-skill
CLI = python3 -IB skills/genie/scripts/genie.py --project lamp
PORT ?= 0
GUARD ?= python3 tools/guard.py

help:
	@echo "make demo | queue | watch | test | package-check | check | browser | install-skill"

demo:
	$(CLI) preview --build examples/lamp --adapter examples/lamp.adapter.js --port "$(PORT)"

queue:
	$(CLI) queue

watch:
	$(CLI) watch

test:
	$(GUARD) focused python3 -IB -m unittest discover -s tests -v

package-check:
	$(GUARD) focused node --check skills/genie/scripts/runtime/overlay.js
	$(GUARD) focused node --check examples/lamp.adapter.js
	$(GUARD) focused python3 -IB tests/check_package.py

check: test package-check

browser:
	$(GUARD) focused python3 -IB tests/check_browser.py

install-skill:
	python3 -IB tools/install_skill.py
