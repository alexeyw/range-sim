# Shooting range

A browser simulator of aiming and firing a 9 mm pistol at an indoor range. You steer the hands with the mouse, line up the sights and press the trigger until the shot breaks. An Xbox controller works too: the pistol's trigger moves as far as you pull RT. On a phone you aim with a finger or by tilting the phone.

**[Open the range](https://alexeyw.github.io/range-sim/)**, or read this [in Russian](README.ru.md).

![Two shots from the full-size pistol and a magazine change](media/shot.webp)

The bullet goes where the sights point at the moment the shot breaks. If your hands sway, the front sight sits off center or you jerk the trigger, the hole moves by that much, and the results screen says which of them it was. Every shot also keeps its sight picture: where the front sight stood in the notch, or the dot in the window, when the shot broke.

![Results screen: the target, ten shots with the sight picture and the cause of each miss, and the settings](media/results.jpg)

## What you can shoot

| | |
| --- | --- |
| Pistols | five in 9 mm: full-size, short slide, long slide, one with a hammer, whose first shot is double action, and a full-auto one for fun |
| Targets | ISSF 25 m, a training bullseye, IPSC cardboard, six falling plates against the clock |
| Gear | fiber-optic sights, red dot, occluded dot, compensator, weapon light, competition trigger |

Gear changes how the pistol behaves, not only how it looks: mass, balance, muzzle rise, sight line, bullet speed. The hammer-fired pistol has no rail, thread or optic cut, so it only takes the trigger.

The full-auto pistol is there for fun, not for practice. It looks like the full-size one and fires for as long as you hold the trigger, 20 rounds a second, so 17 rounds last less than a second. The muzzle climbs, and the results screen says which round of the burst was the first to miss. On IPSC cardboard at 5 m it is usually the fourth, and pulling the sights down while it fires keeps more of them on the target. In the lesson and the walk-back drill it fires single shots.

**The screen flickers during a burst.** I kept the muzzle flash dim there, but if flashing light is dangerous for you, leave this pistol alone.

You can shoot with one eye closed or both open. With both open you see double, as in real life: focus on the front sight and the target splits in two. How strong the second image is differs from person to person, so there is a slider for it: 20% is a faint ghost, 100% makes both equally solid. From 70% up a hint tells you which one to aim with.

You can move your focus from the front sight to the target and back between shots, or while you press. The one you look at is sharp, the other is blurred. With both eyes open there is a third way, picked in the menu: the eyes stay on the target while the front sight is sharp. The target is blurred but single, and the pistol splits in two.

The occluded dot is a red dot with tape over the front glass, a way to practice looking at the target. Your aiming eye sees the dot on the tape and the other eye sees the target, so together the dot sits on the target. Look at the optic instead (T) and the target disappears. How strongly the second eye takes over in the window is my guess, and it differs from person to person.

The first visit starts with a lesson at the firing line: five short steps, each one ends when you have done it. You can skip it or take it again from the menu. The lesson uses its own bullseye and gives you back your target and distance when it ends.

The menu also has a walk-back drill: five shots at an IPSC cardboard target from 5 m, then the target moves back to 7, 10, 15 and 25 m, five shots at each. It is not pass or fail. The result shows how far out every shot stays in the A zone, where shots start to leave it, and the sight picture of each one. You can repeat it with another focus and compare the runs side by side. The focus only changes what you see: the simulator adds no scatter for it, so the comparison shows how well you aim with each picture, not how your eyes affect real shooting. Five shots per distance is a small sample, so a difference of one or two hits may be luck.

The game speaks English, Spanish, French, German, Italian, Chinese, Hindi and Russian. It starts in your browser's language.

Units are your choice too: meters, grams and newtons, or yards, ounces, pounds and inches. With yards the target really hangs at 10 yards, not at 10 meters under another name. The game starts with yards if your clock is set to a US time zone.

## Controls

| Mouse or trackpad, and keyboard | |
| --- | --- |
| move | your arms; the sights lag behind and settle |
| hold Space or left button | pressure on the trigger; let go before the break and there is no shot |
| hold Shift or right button | hold your breath: it helps for 7 seconds, then the tremor grows |
| R | change the magazine |
| E or wheel click | close or open the other eye |
| T | look at the target or back at the front sight |
| ↓, ↑ | lower the pistol to rest your arms, raise it |
| wheel or two fingers | how fast you press |
| F | weapon light |
| Esc | results and settings |

With the pistol lowered, the left button changes the magazine and the right one opens the results.

| Controller | |
| --- | --- |
| RT, LT | trigger, breath |
| either stick | aim |
| X, Y, B | magazine, other eye, lower the pistol |
| A | look at the target or back at the front sight |
| View | skip the lesson; in the menu, start the walk-back drill |
| D-pad up | weapon light |
| Menu | results and settings |

The menu works from the controller too, except the GitHub link. The D-pad or the left stick moves the frame, A presses a button or opens a list or slider, and there the D-pad changes the value: A finishes, B closes a list without choosing. Elsewhere B goes back to the main button and then to the range. The right stick scrolls. X, Y and View press their buttons from anywhere.

These are the Xbox names. With a DualSense connected, the game shows its own signs instead.

A DualSense can also push back. Tick "Trigger resistance" in the menu with the mouse the first time, and pick the controller in the browser's window: R2 then stops at the wall, gives way when the shot breaks and clicks at the reset. The sport trigger pushes back less than the factory one. On the hammer-fired pistol the first shot is long and heavy, and after it the wall comes earlier. The full-auto one shakes R2 in time with the burst, which I have only tested with a simulated controller. Single shots feel the same on all pistols without a hammer. The controller has eight steps of strength and its maker gives no newtons, so you can compare the pistols with each other but not with a real trigger. This works in Chrome, Edge and Opera on a computer. It is written from public descriptions of the controller. One player has tried it on a real DualSense over a cable and felt the take-up, the wall and the break. **The click at the reset and Bluetooth have not been confirmed yet**.

| Phone | |
| --- | --- |
| left thumb | aim: slide anywhere outside the trigger area |
| right thumb | trigger: slide down, and the pistol's trigger moves as far as your thumb does |
| tilt | aim with the phone itself, if you tick it on the first screen; Center puts the sights back on the middle of the target |
| buttons | menu, magazine, lower the pistol, other eye, target focus, breath, weapon light |

The phone works upright or on its side.

## What it needs

A computer with a mouse, a trackpad or a controller, or a phone, and a browser with WebGL 2, AVIF and hardware acceleration. Tested in Chrome on a Mac and on one phone; Safari and Firefox on a computer are untested.

The first load is 17 MB, on a phone 12 MB with smaller textures. Another pistol adds 2 MB, the hammer-fired one 7 MB. On an M1 Pro a 1920 × 1080 frame takes 7 ms. When the graphics card cannot keep up, the game lowers the resolution by itself.

## Run it yourself

It is a static page with nothing to install or build. Browsers do not load modules from `file://`, so serve the folder. With [Node](https://nodejs.org):

```bash
npm start
```

Then open http://localhost:8795. `npm test` checks the physics, the lesson, the drill, the controllers, the phone controls and the translations.

To play your copy on a phone in the same Wi-Fi network, run `npm run phone` and open the address it prints. Browsers report tilt only over https, so the server signs a certificate for itself (this needs `openssl`) and the phone warns you about it once.

## How real is it

The physics runs in steps of 1 ms. Sight radius, weights, trigger pull and the ISSF target come from published figures, and the hand tremor is scaled from a measurement of one elite shooter. Other numbers are guesses tuned by feel, such as how the finger pulls the barrel aside, recoil force, barrel spread and how firmly the hands hold the full-auto pistol. Each guess is marked in `src/config/` with the word «допущение» (assumption). [README.ru.md](README.ru.md) lists what was measured and what was not.

The gunshots, casings, magazine and slide were recorded at a real range. The phone squashed the start of each shot, so its punch was restored by ear. The sounds of hits on walls and steel are computed.

## How it is made

- `src/sim/` is the physics, without graphics. It also runs in Node, where the tests check it.
- `src/view/` draws the range, hands and pistol, and plays the sound, with [Three.js](https://threejs.org) from `lib/three/`.
- `src/words/` has one file per language. `index.js` there explains how to add one.
- `assets/` builds every model, texture and the baked light in [Blender](https://www.blender.org/download/) 5.2 from Python code. `sh assets/build.sh` makes them all again in about ten minutes on an M1 Pro; it also needs Node and ffmpeg.

Comments in the code are in Russian.

## License

Code, models, textures and sounds are under the [MIT License](LICENSE). The repository also contains:

- [Three.js](lib/three/LICENSE), MIT
- the [Draco](lib/three/addons/libs/draco/LICENSE) decoder, Apache 2.0
- a hand from [Human Base Meshes](https://www.blender.org/download/demo-files/) by Blender Studio, CC0, in `assets/arm.npz`

The pistols follow the layout of common 9 mm pistols and carry no maker's name. This project is not affiliated with any firearms manufacturer.
