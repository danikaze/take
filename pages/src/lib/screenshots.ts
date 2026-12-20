const descriptions = {
  'workspace empty':
    'Welcome screen with the drop area, Open media button and empty recent files list.',
  'workspace full':
    'English cue 47 selected in the subtitle table and on the waveform, with the same line visible in Preview.',
  jobs: 'Two pending changes, removing stream 4 and editing subtitle 3, share a single FFmpeg command.',
  organize:
    'Organize in the Streams toolbar with a tooltip explaining language order and immediate execution.',
  'preview sub selector':
    'English selected in the open Preview menu while Spanish is selected in Streams and Timeline.',
  'streams filter selector':
    'Streams filter offering All, Video streams, Audio streams and Subtitle streams.',
  'dual timeline':
    'Spanish cues in green and Italian cues in blue over the same waveform.',
  'timeline split':
    'The waveform fills the top half and Spanish cues fill the bottom half.',
  'timeline dual split':
    'A separate waveform above two narrow rows of Spanish and Italian cues.',
  'timeline taller': 'Spanish cues have extra space below a compact waveform.',
  settings: 'Settings index beside Appearance, Playback and Files & output.',
  'settings shortcuts':
    'Shortcut filter, editable key assignments, clear buttons and Reset to defaults.',
  ffmpeg:
    'System and Take installations of FFmpeg and ffprobe with the Take-provided pair selected.',
  'ffmpeg update':
    'Version selection showing installed, same-version and older FFmpeg builds.',
};
export type Capture = keyof typeof descriptions;
export function screenshot(name: Capture) {
  const small = [
    'workspace empty',
    'settings',
    'settings shortcuts',
    'ffmpeg',
    'ffmpeg update',
  ].includes(name);
  return {
    src:
      import.meta.env.BASE_URL +
      'assets/' +
      encodeURIComponent('Take v1.0.0 ' + name + '.png'),
    alt: descriptions[name],
    width: small ? 1010 : 1331,
    height: small ? 713 : 770,
  };
}
