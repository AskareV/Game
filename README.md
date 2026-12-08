# Ecos de Valdren

RPG de acción 2D hecho con HTML5 + JavaScript, sin motores ni librerías externas.

Sales de la aldea de Valdren a un mundo abierto lleno de monstruos. Cuanto más te alejas, más
fuertes son los enemigos y mejor es su botín.

## Cómo se juega

| Tecla | Acción |
| --- | --- |
| `WASD` / flechas | Moverse |
| `Espacio` / clic | Atacar (con el ratón apuntas hacia el cursor) |
| `Q` | Beber una poción |
| `I` | Personaje, estadísticas e inventario |
| `E` | Usar la herrería (en la aldea) |
| `F11` | Pantalla completa (versión de escritorio) |

- **Niveles:** cada nivel da 3 puntos para repartir entre Fuerza, Defensa, Vitalidad y Agilidad.
- **Objetos:** armas, armaduras, cascos y anillos, con 5 rarezas (común → legendario) y bonus aleatorios.
- **Herrería:** mejora cualquier objeto hasta +10 a cambio de oro. También vende pociones.
- **Enemigos de élite:** más grandes y con borde dorado; siempre sueltan un objeto.
- **Aldea:** zona segura donde la vida se regenera rápido.
- La partida se guarda sola.

## Jugar en el navegador

Abre `index.html` en el navegador.

## Versión de escritorio

Cada vez que se suben cambios del juego, GitHub Actions genera los ejecutables (sin firma digital):

- Windows: `.exe` portable (no necesita instalación)
- Mac: `.zip` con la app
- Linux: `.AppImage`

Se descargan desde la pestaña **Actions** del repositorio, entrando en la última ejecución de
"Ejecutables". Como no están firmados, Windows muestra "Windows protegió su PC" la primera vez:
pulsa "Más información" y luego "Ejecutar de todas formas".

Para probarlo o generarlo en tu computadora (requiere Node.js):

```bash
npm install
npm start        # abre el juego en una ventana
npm run dist     # genera el ejecutable en la carpeta dist/
```

## Estructura

- `index.html`, `css/style.css`: página y menús.
- `js/data.js`: datos editables (rarezas, objetos, enemigos).
- `js/game.js`: lógica del juego.
- `main.js`: ventana de escritorio (Electron).
- `.github/workflows/build.yml`: generación automática de ejecutables.
