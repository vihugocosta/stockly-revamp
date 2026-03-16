export type Competency = 'NR-10' | 'NR-12' | 'NR-35' | 'Geral' | 'Operação de Empilhadeira' | 'Soldagem';

export interface Employee {
  id: string;
  name: string;
  photo: string;
  role: string;
  competencies: Competency[];
}

export interface Tool {
  id: string;
  name: string;
  description: string;
  requiredCompetencies: Competency[];
  totalQuantity: number;
  availableQuantity: number;
}

export interface Movement {
  id: string;
  toolId: string;
  employeeId: string;
  type: 'checkout' | 'checkin';
  date: string;
  quantity: number;
  previousQuantity?: number;
  newQuantity?: number;
}
