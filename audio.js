class DetectorMusical {
    constructor() {
        this.contexto = null;
        this.stream = null;
        this.intervalo = null;
        this.notas = [];
        this.ultimaNota = null;
        this.repeticiones = 0;
    }

    async iniciar(alDetectar) {
        this.stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            }
        });

        this.contexto = new AudioContext();
        await this.contexto.resume();

        const fuente = this.contexto.createMediaStreamSource(this.stream);
        this.analizador = this.contexto.createAnalyser();
        this.analizador.fftSize = 8192;

        fuente.connect(this.analizador);

        this.notas = [];
        this.ultimaNota = null;
        this.repeticiones = 0;

        this.intervalo = setInterval(() => {
            const nota = this.detectarNota();

            if (nota === null) {
                this.ultimaNota = null;
                this.repeticiones = 0;
                return;
            }

            if (nota === this.ultimaNota) {
                this.repeticiones++;
            } else {
                this.ultimaNota = nota;
                this.repeticiones = 1;
            }

            if (this.repeticiones === 2) {
                if (this.notas.at(-1) !== nota) {
                    this.notas.push(nota);
                    alDetectar([...this.notas]);
                }
            }
        }, 100);
    }

  detectarNota() {
    const analizador = this.analizador;

    const datos = new Float32Array(
        analizador.frequencyBinCount
    );

    analizador.getFloatFrequencyData(datos);

    const sampleRate = this.contexto.sampleRate;

    let maximo = -Infinity;
    let indice = -1;

    for (let i = 1; i < datos.length; i++) {
        const frecuencia =
            i * sampleRate / analizador.fftSize;

        if (frecuencia < 80 || frecuencia > 6000) {
            continue;
        }

        if (datos[i] > maximo) {
            maximo = datos[i];
            indice = i;
        }
    }

    const diagnostico = document.getElementById("diagnostico");

    if (indice === -1 || maximo < -100) {
        if (diagnostico) {
            diagnostico.textContent =
                "No se encuentra una frecuencia suficientemente intensa";
        }

        return null;
    }

    const frecuencia =
        indice * sampleRate / analizador.fftSize;

    const nota = Math.round(
        69 + 12 * Math.log2(frecuencia / 440)
    );

    if (diagnostico) {
        diagnostico.textContent =
            "Frecuencia: " + frecuencia.toFixed(1) +
            " Hz | Nota MIDI: " + nota +
            " | Intensidad: " + maximo.toFixed(1) + " dB";
    }

    return nota;
}

    async detener() {
        clearInterval(this.intervalo);
        this.intervalo = null;

        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }

        if (this.contexto) {
            await this.contexto.close();
        }
    }
}