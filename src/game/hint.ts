/** Tiny looping pictures that show, without a word, what a new seed does. 3.2 s loops. */
import type { SeedKind } from '../sim/types';
const ground = '<path d="M0 82H168V104H0Z" fill="#4d9463"/><path d="M0 82H168V85H0Z" fill="#7cc47f"/>';
const seed = (c: string, cls: string) => `<g class="${cls}"><circle r="7" fill="${c}"/><circle cx="-2" cy="-2.500" r="2.200" fill="#fff8"/></g>`.replace(/00"/g, '"');
const wood = (x: number, y: number, w: number, h: number, cls = '') => `<path class="${cls}" d="M${x} ${y}h${w}v${h}h${-w}Z" fill="#e0a45e" stroke="#a8652e" stroke-width="1.5"/>`;
const bot = (x: number, y: number, cls: string) => `<g transform="translate(${x} ${y})"><g class="${cls}"><path d="M-9 0v-13q0-5 9-5t9 5v13Z" fill="#d9683a"/><circle cy="-9" r="4.500" fill="#fff3c9"/><circle cy="-9" r="2" fill="#3a2440"/></g></g>`.replace(/500"/g, '5"');
const anim = (name: string, frames: string, extra = '') => `<style>@keyframes ${name}{${frames}}.${name}{animation:${name} 3.2s infinite;${extra}}</style>`;

export const HINTS: Record<SeedKind, string> = {
  vine: `<svg viewBox="0 0 168 104">${ground}
    ${anim('v1', '0%{transform:translate(-8px,18px)}18%{transform:translate(28px,30px)}30%,100%{transform:translate(48px,75px)}')}
    ${anim('v2', '0%,34%{stroke-dashoffset:60}48%,100%{stroke-dashoffset:0}', 'stroke-dasharray:60')}
    ${anim('v3', '0%,50%{transform:none}66%,100%{transform:rotate(-82deg)}', 'transform-origin:50% 100%')}
    ${anim('v4', '0%,56%{transform:none}72%,100%{transform:translate(-8px,40px) rotate(-9deg)}', 'transform-origin:50% 50%')}
    ${anim('v5', '0%,62%{transform:none;opacity:1}74%{transform:translateY(38px) rotate(-20deg);opacity:1}80%,100%{transform:translateY(38px) scale(0);opacity:0}', 'transform-origin:50% 100%')}
    ${wood(140, 42, 6, 40)}${wood(106, 42, 6, 40, 'v3')}${wood(98, 35, 56, 7, 'v4')}${bot(126, 35, 'v5')}
    <path class="v2" d="M50 74Q74 46 107 58" fill="none" stroke="#4fa862" stroke-width="4" stroke-linecap="round"/>${seed('#58b56b', 'v1')}</svg>`,
  mushroom: `<svg viewBox="0 0 168 104">${ground}
    ${anim('m1', '0%{transform:translate(-10px,14px);animation-timing-function:ease-in}28%{transform:translate(58px,46px);animation-timing-function:ease-out}48%{transform:translate(104px,8px);animation-timing-function:ease-in}62%{transform:translate(134px,24px)}70%,100%{transform:translate(142px,24px)}')}
    ${anim('m2', '0%,27%{transform:none}31%{transform:scale(1.15,.6)}38%{transform:scale(.94,1.12)}46%,100%{transform:none}', 'transform-origin:50% 100%')}
    ${anim('m3', '0%,62%{transform:none}72%,100%{transform:scale(0) rotate(90deg)}', 'transform-origin:50% 50%')}
    <path d="M122 40h34v42h-34Z" fill="#7f87a3" stroke="#565d7c" stroke-width="1.5"/>${bot(142, 40, 'm3')}
    <g class="m2"><path d="M52 66h12l2 17H50Z" fill="#fff1dc"/><path d="M34 67q2-16 24-16t24 16q-24 7-48 0Z" fill="#ff7f9c"/><circle cx="50" cy="59" r="3" fill="#fff1f0"/><circle cx="66" cy="60" r="3.5" fill="#fff1f0"/></g>${seed('#58b56b', 'm1')}</svg>`,
  root: `<svg viewBox="0 0 168 104">
    ${anim('r1', '0%{transform:translate(-8px,10px)}24%,34%{transform:translate(96px,51px);opacity:1}38%,100%{transform:translate(96px,51px);opacity:0}')}
    ${anim('r2', '0%,36%{transform:translateY(50px)}66%,100%{transform:none}')}
    ${anim('r3', '0%,40%{transform:none}66%,100%{transform:translate(8px,-24px) rotate(24deg)}', 'transform-origin:50% 50%')}
    ${anim('r4', '0%,46%{transform:none}62%{transform:translate(24px,-14px) rotate(60deg)}76%{transform:translate(38px,30px) rotate(150deg);opacity:1}82%,100%{transform:translate(38px,30px) scale(0);opacity:0}', 'transform-origin:50% 50%')}
    <path class="r2" d="M84 104V46q1-9 12-9t12 9v58Z" fill="#b98a5e" stroke="#7d5239" stroke-width="1.5"/>${ground}
    ${wood(76, 65, 6, 17)}${wood(122, 65, 6, 17)}${wood(68, 58, 68, 7, 'r3')}${bot(116, 58, 'r4')}${seed('#b98a5e', 'r1')}</svg>`,
  gourd: `<svg viewBox="0 0 168 104">${ground}
    ${anim('g1', '0%{transform:translate(-8px,20px) scale(.32)}20%,30%{transform:translate(34px,74px) scale(.32)}46%{transform:translate(38px,61px) scale(1)}66%{transform:translate(92px,61px) scale(1) rotate(150deg)}84%,100%{transform:translate(122px,61px) scale(1) rotate(230deg)}', 'transform-origin:0 0;transform-box:view-box!important')}
    ${anim('g2', '0%,62%{transform:none}74%,100%{transform:translate(8px,2px) rotate(80deg)}', 'transform-origin:50% 100%')}
    ${anim('g3', '0%,64%{transform:none}76%,100%{transform:translate(12px,31px) rotate(16deg)}', 'transform-origin:50% 50%')}
    ${anim('g4', '0%,68%{transform:none}76%,100%{transform:scale(1.2,0)}', 'transform-origin:50% 100%')}
    <path class="g2" d="M112 46h8v36h-8Z" fill="#7f87a3" stroke="#565d7c" stroke-width="1.5"/><path class="g2" d="M148 46h8v36h-8Z" fill="#7f87a3" stroke="#565d7c" stroke-width="1.5"/><path class="g3" d="M106 38h56v8h-56Z" fill="#7f87a3" stroke="#565d7c" stroke-width="1.5"/>${bot(134, 82, 'g4')}
    <g class="g1"><circle r="21" fill="#f2c84b"/><path d="M0-21Q-24 0 0 21M0-21Q24 0 0 21M0-21V21" fill="none" stroke="#6aa34f" stroke-width="3.5"/></g></svg>`,
};
