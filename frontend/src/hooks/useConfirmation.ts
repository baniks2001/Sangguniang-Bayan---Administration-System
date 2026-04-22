import { useState, useCallback } from 'react';

export interface ConfirmationState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  type: 'danger' | 'warning' | 'info' | 'success';
  onConfirm: () => void;
}

export const useConfirmation = () => {
  const [state, setState] = useState<ConfirmationState>({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    type: 'warning',
    onConfirm: () => {},
  });

  const [isLoading, setIsLoading] = useState(false);

  const confirm = useCallback((options: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info' | 'success';
    onConfirm: () => void | Promise<void>;
  }) => {
    setState({
      isOpen: true,
      title: options.title,
      message: options.message,
      confirmText: options.confirmText || 'Confirm',
      cancelText: options.cancelText || 'Cancel',
      type: options.type || 'warning',
      onConfirm: async () => {
        setIsLoading(true);
        try {
          await options.onConfirm();
        } finally {
          setIsLoading(false);
          setState(prev => ({ ...prev, isOpen: false }));
        }
      },
    });
  }, []);

  const cancel = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: false }));
    setIsLoading(false);
  }, []);

  const close = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: false }));
    setIsLoading(false);
  }, []);

  return {
    confirmationState: state,
    isLoading,
    confirm,
    cancel,
    close,
  };
};

export default useConfirmation;
