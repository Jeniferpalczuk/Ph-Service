'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { User, Session } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';

interface AuthContextType {
    user: User | null;
    session: Session | null;
    loading: boolean;
    isAuthenticated: boolean;
    signInWithGoogle: () => Promise<void>;
    signInWithEmail: (email: string, password: string) => Promise<void>;
    updatePassword: (password: string) => Promise<void>;
    signOut: () => Promise<void>;
    // Legacy compatibility
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const SESSION_TIMEOUT_MS = 5_000;
const SESSION_TIMEOUT_MESSAGE = 'SUPABASE_SESSION_TIMEOUT';

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);
    const supabase = useMemo(() => createClient(), []);
    const router = useRouter();

    useEffect(() => {
        // Get initial session
        const getSession = async () => {
            let timeoutId: ReturnType<typeof setTimeout> | undefined;

            try {
                const result = await Promise.race([
                    supabase.auth.getSession(),
                    new Promise<never>((_, reject) => {
                        timeoutId = setTimeout(
                            () => reject(new Error(SESSION_TIMEOUT_MESSAGE)),
                            SESSION_TIMEOUT_MS
                        );
                    }),
                ]);

                const session = result.data.session;
                setSession(session);
                setUser(session?.user ?? null);
            } catch (error) {
                if (error instanceof Error && error.message === SESSION_TIMEOUT_MESSAGE) {
                    console.warn(
                        `[supabase-auth] A leitura da sessão excedeu ${SESSION_TIMEOUT_MS}ms; exibindo a tela de login.`
                    );
                } else {
                    console.warn('[supabase-auth] Não foi possível carregar a sessão:', error);
                }

                setSession(null);
                setUser(null);
            } finally {
                if (timeoutId) {
                    clearTimeout(timeoutId);
                }
                setLoading(false);
            }
        };

        getSession();

        // Listen for auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            async (_event: string, session: Session | null) => {
                setSession(session);
                setUser(session?.user ?? null);
                setLoading(false);
            }
        );

        return () => subscription.unsubscribe();
    }, [supabase]);

    const signInWithGoogle = async () => {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/auth/callback`,
            },
        });
        if (error) {
            console.error('Error signing in with Google:', error);
            throw error;
        }
    };

    const signInWithEmail = async (email: string, password: string) => {
        const { error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });
        if (error) {
            throw error;
        }
        router.push('/');
    };

    const updatePassword = async (password: string) => {
        const { error } = await supabase.auth.updateUser({
            password: password
        });
        if (error) {
            console.error('Error updating password:', error);
            throw error;
        }
        toast.success('Senha atualizada com sucesso!');
    };

    const signOut = async () => {
        const { error } = await supabase.auth.signOut();
        if (error) {
            console.error('Error signing out:', error);
            throw error;
        }
        router.push('/login');
    };

    return (
        <AuthContext.Provider value={{
            user,
            session,
            loading,
            isAuthenticated: !!user,
            signInWithGoogle,
            signInWithEmail,
            updatePassword,
            signOut,
            logout: signOut, // Legacy compatibility
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
