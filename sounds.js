/* Sounds of Conquering Settlers as data for audio.js (format at the top of that file). A quiet village; only the horn and the bell are meant to be noticed. */
window.SOUNDS = (function () {
  const n = (f, to, t, v, type, d, q, a) => ({ w: 'noise', f, to, t, v, type, d, q, a }), o = (w, f, to, t, v, d, a) => ({ w, f, to, t, v, d, a: a || .008 });
  return {
    air: { bed: true, f: 380, q: .4, type: 'lowpass', v: .028, sway: .4 },
    // enemy: a low horn when a wave sets out, a bell when a building is hit
    horn: { layers: [o('sawtooth', 146, 147, .75, .1, 0, .09), o('triangle', 146, 147, .75, .2, 0, .09), o('sawtooth', 196, 197, 1.1, .1, .85, .12), o('triangle', 196, 197, 1.1, .2, .85, .12)], prio: 2, gap: 4 },
    alarm: { layers: [0, .32, .64].flatMap(d => [o('triangle', 740, 735, .3, .2, d), o('sine', 1480, 1470, .22, .07, d)]), prio: 2, gap: 9 },
    lost: { layers: [n(700, 90, .7, .3), o('sine', 110, 45, .5, .24)], prio: 2, gap: .5 },
    // fighting
    sword: { layers: [n(3600, 2400, .06, .3, 'bandpass', 0, 2), o('triangle', 1750, 1500, .08, .07)], prio: 0, gap: .13 },
    bow: { layers: [n(1500, 600, .08, .2, 'bandpass'), o('triangle', 240, 170, .06, .12)], prio: 0, gap: .16 },
    // the village at work, only what is in view
    axe: { layers: [n(1100, 500, .045, .13, 'bandpass'), o('sine', 190, 120, .06, .07)], prio: 0, gap: .5 },
    pick: { layers: [o('triangle', 1250, 1150, .05, .06), n(2600, 1500, .04, .13, 'bandpass')], prio: 0, gap: .5 },
    // what the player does
    place: [n(500, 220, .1, .2), n(900, 420, .06, .14, 'bandpass', .14), n(900, 420, .06, .14, 'bandpass', .28)],
    built: { layers: [n(900, 420, .06, .13, 'bandpass'), o('sine', 392, 0, .25, .08, .08), o('sine', 523, 0, .35, .07, .18)], gap: 1 },
    squad: { layers: [o('triangle', 294, 0, .16, .1), o('triangle', 440, 0, .26, .09, .14)], gap: 1 },
    order: { layers: [o('sine', 330, 392, .09, .1)], gap: .1 },
    coin: { layers: [o('sine', 1047, 0, .16, .08), o('sine', 1568, 0, .28, .06, .07)], gap: .1 },
    up: [o('sine', 523, 0, .18, .08), o('sine', 659, 0, .18, .07, .1), o('sine', 784, 0, .35, .07, .2)],
    no: { layers: [o('sine', 260, 220, .13, .12)], gap: .2 },
    win: { layers: [[392, 0], [494, .18], [587, .36], [784, .56]].flatMap(([f, d]) => [o('triangle', f, 0, .8, .1, d), o('sine', f / 2, 0, .8, .08, d)]), prio: 2 },
    defeat: { layers: [[330, 0], [294, .3], [247, .6], [196, .95]].map(([f, d]) => o('triangle', f, 0, .9, .13, d, .03)), prio: 2 }
  };
})();
