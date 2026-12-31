# Keep runs serial even with make -j. npm scripts also work without Make.
.NOTPARALLEL:
.PHONY: help demo queue watch test package-check check browser install-skill
CLI = node skills/genie/scripts/genie.cjs --project lamp
PORT ?= 0

help:
	@echo "make demo | queue | watch | test | package-check | check | browser | install-skill"

demo:
	$(CLI) preview --build examples/lamp --adapter examples/lamp.adapter.js --port "$(PORT)"

queue:
	$(CLI) queue

watch:
	$(CLI) watch

test:
	npm test

package-check:
	npm run package-check

check: test package-check

browser:
	npm run test:browser

install-skill:
	node tools/install-skill.cjs
