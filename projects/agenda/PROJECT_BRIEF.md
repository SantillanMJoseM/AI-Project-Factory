# Brief — Agenda Consultorios

## Propósito

Demo de portfolio y base autoalojable para que un sanatorio o consultorio
externo organice turnos de varios profesionales sin superposiciones. Debe
entenderse como **proyecto demostrativo de JSCompany**, no como trabajo de un
cliente real.

## Usuarios

- Paciente: reserva, consulta y cancela con un código, sin crear cuenta.
- Administrador del consultorio: gestiona agenda, turnos, configuración, lista
  de espera y auditoría.

## Alcance implementado (v0.1.0)

1. Reserva pública por especialidad, profesional, práctica, fecha y horario.
2. Código `TUR-XXXX` para consultar o cancelar el turno.
3. Lista de espera cuando no hay horarios.
4. Login de administrador con sesión en base y cambio obligatorio de clave en
   instalaciones reales.
5. Panel con dashboard, agenda diaria por profesional, turnos, configuración,
   lista de espera y auditoría.
6. Sedes, consultorios, especialidades, profesionales, prácticas, horarios y
   excepciones (feriado/licencia).
7. Ciclo de vida: pendiente, confirmada, en sala, atendida, ausente, cancelada.
8. Datos de ejemplo coherentes: 32 turnos en 5 especialidades, 2 sedes y 3
   consultorios.
9. Reinicio diario en modo demo y despliegue en un contenedor con volumen.

## Reglas de negocio

- Un turno requiere paciente, teléfono, práctica, fecha y hora válidos.
- No se permiten superposiciones para el mismo profesional.
- El horario debe pertenecer a la agenda del profesional y respetar feriados y
  licencias.
- Una cancelación libera el horario.
- El estado debe ser coherente con la fecha del turno.
- Zona horaria `America/Argentina/Cordoba`; fechas ISO en la API y formato local
  en la interfaz.

## Fuera de alcance

- Historial clínico, diagnósticos o cualquier dato de salud.
- Envío real de mensajes, recordatorios o cobros.
- Cuentas de pacientes y rol de profesional.
- Integraciones externas y sincronización de calendarios.
- Datos de clientes reales.

## Criterios de aceptación

- Reservar un horario libre devuelve un código y lo ocupa.
- Reservar un horario ocupado o fuera de agenda se rechaza.
- Cancelar libera el horario.
- El panel exige sesión y respeta el cambio obligatorio de contraseña.
- El modo demo muestra credenciales solo bajo el login y se reinicia por día.
- La instalación elige un puerto libre, conserva datos al actualizar y permite
  backup, recuperación y desinstalación.
- Tests y build de producción pasan.

## Privacidad

Solo datos ficticios. Sin información clínica, de salud ni datos personales de
personas reales. No se contacta a ningún teléfono.
