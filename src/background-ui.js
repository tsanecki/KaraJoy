if (!audience) {
  const mode = $('background-mode'), preset = $('background-preset'), message = $('background-message');
  const names = Object.keys(KaraPresets);
  for (const name of names) preset.add(new Option(name,name));
  function display() {
    $('background-choice').hidden = mode.value !== 'preset';
    message.textContent = mode.value === 'random' ? 'Jeden preset na utwór, wspólny dla obu ekranów.' : '';
  }
  async function save() {
    display();
    mode.disabled = preset.disabled = true;
    try {
      const result = await window.kara.saveBackground({mode:mode.value,preset:preset.value});
      current = result.background;
      songVisuals.configure(current);
    } catch (error) {
      mode.value = current.mode;
      preset.value = names.includes(current.preset) ? current.preset : names[0];
      display();
      message.textContent = 'Nie zapisano ustawień. ' + error.message;
    } finally { mode.disabled = preset.disabled = false; }
  }
  let current;
  window.kara.settings().then(result => {
    current = SongBackground.normalize(result.background);
    mode.value = current.mode;
    preset.value = names.includes(current.preset) ? current.preset : names[0];
    display();
    mode.disabled = preset.disabled = false;
    mode.onchange = preset.onchange = save;
  }).catch(error => { message.textContent = error.message; });
}
