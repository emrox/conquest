import './style.css';
import { ConquestApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  new ConquestApp(root);
}
