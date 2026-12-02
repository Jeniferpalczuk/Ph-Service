export type PixBB = {
    id: string;
    pagador: string;
    recebidoEm: string;
    valorCentavos: number;
    incluir: boolean;
};

export function sumPixBB(rows: PixBB[]) {
    return rows.reduce((sum, row) => sum + (row.incluir ? row.valorCentavos : 0), 0) / 100;
}
