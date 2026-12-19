# Mantenimiento Irene: cómo ponerla en marcha (todo desde el navegador)

No hay que instalar nada en el ordenador. Usaremos dos servicios gratuitos:
- **Firebase**: guarda los datos, gestiona el login y envía los avisos al móvil.
- **GitHub**: aloja la web y, cada 15 minutos, mira si hay que mandar algún aviso.

Tardarás unos 25 minutos, y solo hay que hacerlo una vez. Antes de empezar, **descomprime el archivo zip** en el ordenador.

> Mientras no rellenes `docs/config.js`, la app se abre en **modo demostración**: se puede ver y probar, pero no guarda nada.

---

## Parte 1: Firebase

1. Entra en https://console.firebase.google.com y pulsa **Crear un proyecto**. Ponle un nombre (por ejemplo, `mantenimiento-irene`); Google Analytics no hace falta. **El plan gratuito (Spark) es suficiente.**
2. **Authentication** → Comenzar → **Correo electrónico/contraseña** → Habilitar → Guardar.
3. **Firestore Database** → Crear base de datos → elige como ubicación **europe-west1** o **eur3** → **modo de producción** → Crear.
4. Dentro de Firestore, abre la pestaña **Reglas**. Borra lo que haya y pega todo el contenido del archivo **`firestore.rules`** (ábrelo con el Bloc de notas o TextEdit). Pulsa **Publicar**.
5. **Configuración del proyecto** (la rueda dentada) → **General** → en "Tus apps", pulsa el icono **`</>`** (Web). Ponle un nombre y pulsa Registrar. Te enseñará un bloque `firebaseConfig = { ... }`: **copia esos valores en `docs/config.js`**, sustituyendo cada `PEGA-AQUI`.
6. **Configuración del proyecto** → **Cloud Messaging** → **Certificados push web** → **Generar par de claves**. Copia la clave y pégala en `docs/config.js`, en `VAPID_KEY`. Guarda el archivo.
7. **Configuración del proyecto** → **Cuentas de servicio** → **Generar nueva clave privada**. Se descargará un archivo `.json`. **Guárdalo bien y no se lo pases a nadie**: es la llave para mandar avisos. Lo usarás en la parte 3.

## Parte 2: subir la web a GitHub

1. Créate una cuenta en https://github.com si no la tienes.
2. Arriba a la derecha, pulsa **+** → **New repository**. Nombre: `mantenimiento-irene`. Déjalo como **Public**, porque es necesario para que la web sea gratis. Tranquilo: el código queda a la vista, pero **vuestros datos no**, porque están en Firebase protegidos por el login. Pulsa **Create repository**.
3. Pulsa **uploading an existing file**. Arrastra a la ventana la carpeta **`docs`**, la carpeta **`avisos`** y los archivos **`firestore.rules`** y **`README.md`**. Abajo, pulsa **Commit changes**.
4. Ahora crea el archivo que programa los avisos. Lo hacemos a mano porque su carpeta empieza por un punto y el ordenador suele ocultarla:
   - Pulsa **Add file** → **Create new file**.
   - En el nombre, escribe exactamente `.github/workflows/avisos.yml`. Cada `/` crea una carpeta.
   - Abre el archivo `avisos.yml` de la carpeta `.github/workflows` del zip, copia todo su contenido y pégalo.
   - Pulsa **Commit changes**.
5. Activa la web: **Settings** → **Pages** → en "Branch" elige **main** y la carpeta **/docs** → **Save**. Al cabo de uno o dos minutos te dará la dirección, algo como **`https://TU-USUARIO.github.io/mantenimiento-irene/`**.
6. De vuelta en Firebase → **Authentication** → **Configuración** → **Dominios autorizados** → **Agregar dominio** → escribe `TU-USUARIO.github.io`.

## Parte 3: conectar los avisos

En GitHub, dentro del repositorio: **Settings** → **Secrets and variables** → **Actions**.

1. Pestaña **Secrets** → **New repository secret**:
   - Name: `FIREBASE_SERVICE_ACCOUNT`
   - Secret: abre con el Bloc de notas el `.json` que descargaste en el paso 7 de la parte 1, y copia y pega **todo** su contenido.
   - **Add secret**.
2. Pestaña **Variables** → **New repository variable**:
   - Name: `APP_URL`
   - Value: la dirección de tu web, por ejemplo `https://TU-USUARIO.github.io/mantenimiento-irene/`
3. Si queréis el resumen a otra hora que no sean las 9:00, añade otra variable `HORA_RESUMEN` con la hora, por ejemplo `8`.
4. Para comprobar que funciona: pestaña **Actions** → **Avisos** → **Run workflow**. Al cabo de un minuto tiene que salir un ✓ verde.

## Parte 4: primer uso en el móvil

1. Cada uno abre la dirección en su móvil, pulsa **"¿Es la primera vez? Crea tu cuenta"** y pone su correo y una contraseña.
2. La app pregunta **¿Quién eres?** una sola vez.
3. **Instalad la app en el móvil:**
   - **iPhone** (iOS 16.4 o más nuevo): ábrela en **Safari** → botón **Compartir** → **Añadir a pantalla de inicio**. A partir de ahí, abridla **siempre desde ese icono**. En iPhone los avisos solo funcionan así.
   - **Android**: ábrela en **Chrome** → los tres puntos → **Instalar aplicación**.
4. Dentro de la app, pulsa **Activar avisos** y acepta el permiso.

**Recomendado:** cuando los dos tengáis cuenta, en Firebase → **Authentication** → **Configuración** → **Acciones de usuario**, desmarca **"Habilitar la creación (registro)"**. Así nadie más podrá crear una cuenta.

---

## Qué avisos llegan
- **Cita nueva:** cuando uno le apunta una cita al otro, al otro le llega un aviso en los siguientes 15 minutos aproximadamente. GitHub a veces se retrasa un poco.
- **Resumen diario:** a partir de las 9:00 (hora de Madrid), si ese día hay algo apuntado: las citas de cada uno y los exámenes de Irene.

## Cambiar algo de la app más adelante
En GitHub, entra en el archivo (por ejemplo `docs/app.js`), pulsa el lápiz ✏️, cambia lo que sea y pulsa **Commit changes**. En un par de minutos la web estará actualizada.

## Si algo no funciona
- **La web sale en "modo demostración":** `docs/config.js` no tiene los datos de Firebase. Edítalo en GitHub con el lápiz.
- **"El correo o la contraseña no son correctos" nada más crear la cuenta:** revisa que activaste Correo/contraseña (parte 1, paso 2) y el dominio autorizado (parte 2, paso 6).
- **Sale "No tienes permiso" al guardar:** falta pegar las reglas (parte 1, paso 4).
- **No llegan avisos:** mira en GitHub → **Actions** → **Avisos** la última ejecución. Si está en rojo, pulsa en ella para ver el error; normalmente es que el secreto `FIREBASE_SERVICE_ACCOUNT` está mal copiado. En iPhone, comprueba que abres la app desde el icono de la pantalla de inicio.
- **Error "Firebase Cloud Messaging API" desactivada:** en Firebase → Configuración del proyecto → Cloud Messaging, activa la "API de Firebase Cloud Messaging (V1)".

## Qué hay en cada carpeta
| | |
|---|---|
| `docs/` | La app (lo que se ve en la web) |
| `docs/config.js` | Tu configuración de Firebase: lo único que tienes que rellenar |
| `avisos/` | El programa que envía los avisos (lo ejecuta GitHub, no tú) |
| `.github/workflows/avisos.yml` | Le dice a GitHub que ejecute los avisos cada 15 minutos |
| `firestore.rules` | Quién puede ver y cambiar cada cosa (se pega en Firebase) |
