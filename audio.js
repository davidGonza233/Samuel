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
        this.analizador.fftSize = 4096;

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
        const datos = new Float32Array(this.analizador.fftSize);
        this.analizador.getFloatTimeDomainData(datos);

        let energia = 0;

        for (const valor of datos) {
            energia += valor * valor;
        }

        const rms = Math.sqrt(energia / datos.length);

        if (rms < 0.015) return null;

        const frecuenciaMuestreo = this.contexto.sampleRate;
        const minimo = Math.floor(frecuenciaMuestreo / 1000);
        const maximo = Math.floor(frecuenciaMuestreo / 150);

        let mejorRetraso = 0;
        let mejorCorrelacion = 0;

        for (let retraso = minimo; retraso <= maximo; retraso++) {
            let correlacion = 0;
            let potenciaA = 0;
            let potenciaB = 0;

            for (let i = 0; i < datos.length - retraso; i++) {
                const a = datos[i];
                const b = datos[i + retraso];

                correlacion += a * b;
                potenciaA += a * a;
                potenciaB += b * b;
            }

            const normalizada = correlacion /
                Math.sqrt(potenciaA * potenciaB || 1);

            if (normalizada > mejorCorrelacion) {
                mejorCorrelacion = normalizada;
                mejorRetraso = retraso;
            }
        }

        if (mejorCorrelacion < 0.9 || !mejorRetraso) {
            return null;
        }

        const frecuencia = frecuenciaMuestreo / mejorRetraso;

        return Math.round(
            69 + 12 * Math.log2(frecuencia / 440)
        );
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