// En estas marcas (tiempos) gana la menor; en el resto, la mayor.
export const lower = (id: string) => /^(mines|sprint)/.test(id);
