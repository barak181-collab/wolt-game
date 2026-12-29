/** Small looping pictures that show, without a word, what a seed grows into and how the next seed uses it. 4.6 s loops. */
import type { SeedKind } from '../sim/types';
const ground = (d = 'M0 82H168V104H0Z') => `<path d="${d}" fill="#4d9463"/>`;
const seed = (c: string, cls: string) => `<g class="${cls}"><circle r="6.5" fill="${c}" stroke="#3a2440" stroke-width="1.2"/><circle cx="-2" cy="-2.5" r="2" fill="#fff8"/></g>`;
/** the machine, and the flower it turns into at the moment the seed arrives */
const bot = (x: number, y: number, at: number, id: string, fall = '') => `<g transform="translate(${x} ${y})"><g class="${fall}">
  ${anim(`${id}a`, `0%,${at}%{transform:none}${at + 5}%,100%{transform:scale(0)}`, 'transform-box:fill-box;transform-origin:50% 100%')}${anim(`${id}b`, `0%,${at + 1}%{transform:scale(0)}${at + 9}%{transform:scale(1.2)}${at + 13}%,100%{transform:none}`, 'transform-box:fill-box;transform-origin:50% 100%')}
  <g class="${id}a"><path d="M-9 0v-13q0-5 9-5t9 5v13Z" fill="#d9683a" stroke="#3a2440" stroke-width="1.2"/><circle cy="-9" r="4.5" fill="#fff3c9"/><circle cy="-9" r="2" fill="#3a2440"/></g>
  <g class="${id}b"><path d="M0 0V-14" stroke="#2f7a50" stroke-width="3"/>${[0, 60, 120, 180, 240, 300].map((a) => `<circle cx="${(Math.cos(a / 57.3) * 6).toFixed(1)}" cy="${(-17 + Math.sin(a / 57.3) * 6).toFixed(1)}" r="4.6" fill="#ff9db2"/>`).join('')}<circle cy="-17" r="4" fill="#ffcf5c"/></g></g></g>`;
const anim = (name: string, frames: string, extra = '') => `<style>@keyframes ${name}{${frames}}.${name}{animation:${name} 4.6s infinite;${extra}}</style>`;
const box = (x: number, y: number, w: number, h: number, cls: string, fill = '#8d4a3a', line = '#3a1c24') => `<path class="${cls}" d="M${x} ${y}h${w}v${h}h${-w}Z" fill="${fill}" stroke="${line}" stroke-width="1.5"/>`;

export const HINTS: Record<SeedKind, string> = {
  // a seed lands, a bridge grows over the water, the next seed rides across
  vine: `<svg viewBox="0 0 168 104"><path d="M52 88H112V104H52Z" fill="#6fb7cf"/>${ground('M0 82H54V104H0Z')}${ground('M110 82H168V104H110Z')}
    ${anim('v1', '0%{transform:translate(-8px,20px)}14%{transform:translate(34px,75px)}17%{transform:translate(40px,75px);opacity:1}20%,100%{transform:translate(40px,75px);opacity:0}')}
    ${anim('v2', '0%,20%{stroke-dashoffset:84}42%,100%{stroke-dashoffset:0}', 'stroke-dasharray:84')}
    ${anim('v3', '0%,46%{transform:translate(-10px,30px);opacity:1}58%{transform:translate(30px,73px)}80%{transform:translate(132px,73px);opacity:1}82%,100%{transform:translate(132px,73px);opacity:0}')}
    ${bot(144, 82, 79, 'vb')}<path class="v2" d="M36 82H120" fill="none" stroke="#2f7a50" stroke-width="7"/><path class="v2" d="M36 80H120" fill="none" stroke="#7fd08a" stroke-width="2.5"/>${seed('#58b56b', 'v1')}${seed('#58b56b', 'v3')}</svg>`,
  // the next seed bounces off the mushroom, under the hanging glass and up
  mushroom: `<svg viewBox="0 0 168 104">${ground()}
    ${anim('m1', '0%{transform:translate(-8px,34px);opacity:1}16%{transform:translate(70px,75px);opacity:1}19%,100%{transform:translate(70px,75px);opacity:0}')}
    ${anim('m0', '0%,18%{transform:scale(0)}28%{transform:scale(1.15)}32%,52%{transform:none}55%{transform:scale(1.15,.6)}60%{transform:scale(.94,1.12)}66%,100%{transform:none}', 'transform-box:fill-box;transform-origin:50% 100%')}
    ${anim('m2', '0%,40%{transform:translate(-10px,30px);opacity:1;animation-timing-function:ease-in}54%{transform:translate(70px,50px);animation-timing-function:ease-out}68%{transform:translate(112px,12px);animation-timing-function:ease-in}78%{transform:translate(136px,32px);opacity:1}80%,100%{transform:translate(136px,32px);opacity:0}')}
    <path d="M112 48H168V84H112Z" fill="#6a4358"/><path d="M112 48H168V52H112Z" fill="#4d9463"/><path d="M42 0H50V36H42Z" fill="#a9dcd8" stroke="#173a3c" stroke-width="2"/>${bot(144, 48, 77, 'mb')}
    <g class="m0"><path d="M64 68h12l2 15H62Z" fill="#fff1dc"/><path d="M48 69q2-14 22-14t22 14q-22 6-44 0Z" fill="#ff7f9c"/><circle cx="62" cy="62" r="3" fill="#fff1f0"/><circle cx="77" cy="63" r="3" fill="#fff1f0"/></g>${seed('#ff7f9c', 'm1')}${seed('#ff7f9c', 'm2')}</svg>`,
  // the root pulls the tower apart, the machine comes down, the next seed reaches it
  root: `<svg viewBox="0 0 168 104">${ground()}
    ${anim('r1', '0%{transform:translate(-8px,20px);opacity:1}16%{transform:translate(80px,75px);opacity:1}19%,100%{transform:translate(80px,75px);opacity:0}')}
    ${anim('r2', '0%,19%{stroke-dashoffset:60}32%,100%{stroke-dashoffset:0}', 'stroke-dasharray:60')}
    ${anim('r3', '0%,32%{transform:none;opacity:1}37%,100%{transform:scale(.2) rotate(50deg);opacity:0}', 'transform-box:fill-box;transform-origin:50% 50%')}
    ${anim('r4', '0%,35%{transform:none}46%,100%{transform:translateY(40px)}')}
    ${anim('r5', '0%,52%{transform:translate(-10px,24px);opacity:1}64%{transform:translate(50px,75px)}76%{transform:translate(112px,75px);opacity:1}78%,100%{transform:translate(112px,75px);opacity:0}')}
    <path class="r2" d="M80 82Q88 62 104 70M80 82Q100 50 124 46M80 82Q96 74 140 72" fill="none" stroke="#8a5d3d" stroke-width="4" stroke-linecap="round"/>
    ${box(102, 50, 9, 32, 'r3')}${box(138, 50, 9, 32, 'r3')}${box(96, 42, 58, 8, 'r3', '#b9cf62', '#45642c')}${bot(125, 42, 75, 'rb', 'r4')}${seed('#b98a5e', 'r1')}${seed('#b98a5e', 'r5')}</svg>`,
};
