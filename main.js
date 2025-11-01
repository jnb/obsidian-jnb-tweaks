const { Plugin } = require('obsidian');
const { Prec } = require('@codemirror/state');
const { keymap } = require('@codemirror/view');

const EMACS_SET_MARK_CMD = 'emacs-text-editor:set-mark-command';

module.exports = class CtrlSpaceToEmacs extends Plugin {
  onload() {
    console.log('loading plugin: jnb-tweaks');

    // Make ctrl-space trigger emacs mark command
    this.registerEditorExtension(
      Prec.highest(
        keymap.of([
          {
            key: 'Ctrl-Space',
            run: () => {
              this.app.commands.executeCommandById(EMACS_SET_MARK_CMD);
              // handled: stop CM autocomplete, etc.
              return true;  
            },
            preventDefault: true,
          },
        ])
      )
    );

    // Map ctrl-g to escape
    const handler = (evt) => {
      if (evt.ctrlKey && evt.key.toLowerCase() === 'g') {
        evt.preventDefault();
        evt.stopImmediatePropagation();

        // Simulate Escape key
        const escEvent = new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true
        });
        document.dispatchEvent(escEvent);
      }
    };

    // Capture phase so it runs before Obsidian eats the key
    document.addEventListener('keydown', handler, true);
    this.register(() => document.removeEventListener('keydown', handler, true));
  }
};
