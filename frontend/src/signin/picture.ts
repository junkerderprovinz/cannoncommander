// The picture the sign-in page stands in. Each browser keeps its own choice, because the page has no account to ask yet.
import { signInScene, type SignInMark, type SignInScene } from '@glimstone/core';
import logo from '@/assets/brand/cannoncommander.svg?raw';

const KEY = 'cannoncommander-signin-scene';

// Lowest lies the ship's wall, on it the cannons, and the balls on top.
export const SIGN_IN_MARK: SignInMark = {
  svg: logo.replace(/^ {6}<g>/gm, '<g data-sheet="1">').replace(/<g id="bombe/g, '<g data-sheet="2" id="bombe'),
  colours: ['#242626', '#4e5051', '#7e8182', '#ba8331', '#e6bc59'],
};

export function storedScene(): SignInScene {
  try { return signInScene(localStorage.getItem(KEY)); } catch { return signInScene(undefined); }
}

export function storeScene(scene: SignInScene) {
  try { localStorage.setItem(KEY, scene); } catch { /* private mode keeps the usual picture */ }
}
