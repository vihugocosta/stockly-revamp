'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Employee, Tool, Movement, Competency } from './types';
import { db, auth } from './firebase';
import { collection, onSnapshot, doc, setDoc, updateDoc, deleteDoc, query, orderBy } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { handleFirestoreError, OperationType } from './firestore-error';
import Login from '@/components/Login';

interface AppContextType {
  user: User | null;
  employees: Employee[];
  tools: Tool[];
  movements: Movement[];
  addEmployee: (emp: Omit<Employee, 'id'>) => void;
  updateEmployee: (id: string, emp: Omit<Employee, 'id'>) => void;
  removeEmployee: (id: string) => void;
  addTool: (tool: Omit<Tool, 'id' | 'availableQuantity'>) => void;
  updateTool: (id: string, tool: Omit<Tool, 'id' | 'availableQuantity'>) => void;
  removeTool: (id: string) => void;
  recordMovement: (movement: Omit<Movement, 'id' | 'date'>) => { success: boolean; message: string };
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;

    const unsubEmployees = onSnapshot(collection(db, 'employees'), (snapshot) => {
      setEmployees(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Employee)));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'employees'));

    const unsubTools = onSnapshot(collection(db, 'tools'), (snapshot) => {
      setTools(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tool)));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'tools'));

    const qMovements = query(collection(db, 'movements'), orderBy('date', 'desc'));
    const unsubMovements = onSnapshot(qMovements, (snapshot) => {
      setMovements(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Movement)));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'movements'));

    return () => {
      unsubEmployees();
      unsubTools();
      unsubMovements();
    };
  }, [isAuthReady, user]);

  const addEmployee = async (emp: Omit<Employee, 'id'>) => {
    try {
      const newDocRef = doc(collection(db, 'employees'));
      await setDoc(newDocRef, emp);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'employees');
    }
  };

  const updateEmployee = async (id: string, emp: Omit<Employee, 'id'>) => {
    try {
      await updateDoc(doc(db, 'employees', id), emp);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employees/${id}`);
    }
  };

  const removeEmployee = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'employees', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `employees/${id}`);
    }
  };

  const addTool = async (tool: Omit<Tool, 'id' | 'availableQuantity'>) => {
    try {
      const newDocRef = doc(collection(db, 'tools'));
      await setDoc(newDocRef, { ...tool, availableQuantity: tool.totalQuantity });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'tools');
    }
  };

  const updateTool = async (id: string, tool: Omit<Tool, 'id' | 'availableQuantity'>) => {
    try {
      const existingTool = tools.find(t => t.id === id);
      if (!existingTool) return;
      const diff = tool.totalQuantity - existingTool.totalQuantity;
      const newAvailableQuantity = Math.max(0, existingTool.availableQuantity + diff);
      await updateDoc(doc(db, 'tools', id), { ...tool, availableQuantity: newAvailableQuantity });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tools/${id}`);
    }
  };

  const removeTool = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'tools', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tools/${id}`);
    }
  };

  const recordMovement = (movement: Omit<Movement, 'id' | 'date'>) => {
    const tool = tools.find(t => t.id === movement.toolId);
    const employee = employees.find(e => e.id === movement.employeeId);

    if (!tool || !employee) return { success: false, message: 'Ferramenta ou colaborador não encontrado.' };

    let previousQuantity = tool.availableQuantity;
    let newQuantity = tool.availableQuantity;

    if (movement.type === 'checkout') {
      const hasCompetency = tool.requiredCompetencies.every(req => employee.competencies.includes(req));
      if (!hasCompetency) {
        return { success: false, message: `Colaborador não possui as competências necessárias (${tool.requiredCompetencies.join(', ')}).` };
      }

      if (tool.availableQuantity < movement.quantity) {
        return { success: false, message: 'Quantidade indisponível no estoque.' };
      }

      newQuantity = tool.availableQuantity - movement.quantity;
    } else {
      if (tool.availableQuantity + movement.quantity > tool.totalQuantity) {
         return { success: false, message: 'Quantidade devolvida excede o total registrado.' };
      }
      newQuantity = tool.availableQuantity + movement.quantity;
    }

    const newMovement: Omit<Movement, 'id'> = {
      ...movement,
      date: new Date().toISOString(),
      previousQuantity,
      newQuantity,
    };

    // Execute Firestore updates
    try {
      const movementRef = doc(collection(db, 'movements'));
      setDoc(movementRef, newMovement);
      updateDoc(doc(db, 'tools', tool.id), { availableQuantity: newQuantity });
      return { success: true, message: 'Movimentação registrada com sucesso.' };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'movements/tools');
      return { success: false, message: 'Erro ao registrar movimentação.' };
    }
  };

  if (!isAuthReady) return null;

  if (!user) {
    return <Login />;
  }

  return (
    <AppContext.Provider value={{ user, employees, tools, movements, addEmployee, updateEmployee, removeEmployee, addTool, updateTool, removeTool, recordMovement }}>
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useAppContext must be used within AppProvider');
  return context;
};
