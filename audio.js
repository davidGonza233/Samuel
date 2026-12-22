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

    const frecuenciaMuestreo = this.contexto.sampleRate;

    let mayorIntensidad = -Infinity;
    let indiceMayor = -1;

    for (let i = 1; i < datos.length; i++) {
        const frecuencia =
            i * frecuenciaMuestreo / analizador.fftSize;

        if (frecuencia < 150 || frecuencia > 3000) {
            continue;
        }

        if (datos[i] > mayorIntensidad) {
            mayorIntensidad = datos[i];
            indiceMayor = i;
        }
    }

    // Ignorar señales demasiado débiles
    if (indiceMayor === -1 || mayorIntensidad < -80) {
        return null;
    }

    const frecuencia =
        indiceMayor * frecuenciaMuestreo / analizador.fftSize;

    const nota = Math.round(
        69 + 12 * Math.log2(frecuencia / 440)
    );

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