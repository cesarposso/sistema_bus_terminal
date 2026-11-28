"""Servicios externos o sin persistencia propia (pasarela de pago y notificaciones).

Cada servicio se define como una *interfaz* (clase abstracta) y una implementación
simulada para desarrollo. Cuando haya una pasarela real (Wompi, PayU, etc.) solo se
crea otra implementación y se cambia la función ``get_...`` correspondiente.
"""
