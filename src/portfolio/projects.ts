export interface GameProject {
  id: number;
  title: string;
  code: string;
  metaLine: string;
  engine: string;
  role: string;
  summary: string;
  techLine: string;
  techHighlights: string[];
  desc: string;
  hint: string;
  streamUrl: string;
}

export const INITIAL_GAME_PROJECTS: GameProject[] = [
  {
    id: 1,
    title: 'Mission Ascend',
    code: 'PROYECT_01 // UNREAL ENGINE 5',
    metaLine: 'GAME 01 · C++ and Blueprints · Endless Riser',
    engine: 'Unreal Engine 5 · C++',
    role: 'Gameplay & Mechanics Programmer',
    summary: 'Therapeutic endless riser where the patient evades obstacles while flying and their reaction times get recorded.',
    techLine: '·Regenerative Map and Obstacles, Endless Rising Mechanic',
    techHighlights: [
      'Regenerative Map and Obstacles',
      'Endless Rising Mechanic',
      'Spaceship control and evasion in Unreal Engine 5 / C++' 
    ],
    desc: 'Lanza el streaming interactivo de Mission Ascend o prueba el receptor local de entradas.',
    hint: 'Mission Ascend — Selecciona "Jugar" para abrir el reproductor con foco automático.',
    streamUrl: ''
  },
  {
    id: 2,
    title: 'Thalassophobia',
    code: 'PROYECT_02 // UNREAL ENGINE 5',
    metaLine: 'GAME 02 · C++ and Blueprints · Survival Horror Game',
    engine: 'C++ y Blueprints · Juego Survival Horror',
    role: 'Simulation & Systems Programmer',
    summary: 'Thalassophobia is a retro-inspired survival horror game set inside a destroyed underwater research facility that doubles as an aquarium. Solve puzzles, manage limited resources, and survive against horrifying creatures.',
    techLine: "· AI State Tree , Enemy AI's , Shooting Mechanics , Camera System.",
    techHighlights: [
      'AI State Tree',
      "Enemy AI's",
      'Shooting Mechanics & Camera System'
    ],
    desc: 'Lanza el streaming interactivo de Thalassophobia o prueba el receptor local de entradas.',
    hint: 'Thalassophobia — Selecciona "Jugar" para abrir el reproductor con foco automático.',
    streamUrl: ''
  },
  {
    id: 3,
    title: 'Space Hunters',
    code: 'PROYECT_03 // UNREAL ENGINE 5',
    metaLine: 'GAME 03 · C++ and Blueprints · Top-Down Shooter',
    engine: 'C++ y Blueprints · Top-Down Shooter',
    role: 'Combat & AI Mechanics Programmer',
    summary: 'Top-Down Shooter with enemy spawn waves.',
    techLine: '·Proyectiles Gameplay mechanics with linetraces and enemy spawn system.',
    techHighlights: [
      'Gameplay mechanics of proyectiles with linetraces',
      'Enemy spawn waves system ',
      'C++ y Blueprints'
    ],
    desc: 'Lanza el streaming interactivo de Space Hunters o prueba el receptor local de entradas.',
    hint: 'Space Hunters — Selecciona "Jugar" para abrir el reproductor con foco automático.',
    streamUrl: ''
  }
];
