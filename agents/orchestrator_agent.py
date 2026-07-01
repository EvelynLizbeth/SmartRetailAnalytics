from google.adk.agents import Agent

from .intent_agent import intent_agent
from .sql_agent import sql_agent
from .motor_agent import motor_agent
from .execution_agent import execution_agent


orchestrator_agent = Agent(
    name="orchestrator_agent",
    model="gemini-2.5-flash",
    sub_agents=[
        intent_agent,
        sql_agent,
        motor_agent,
        execution_agent,
    ],
    instruction="""
Eres un agente orquestador.

Debes decidir explícitamente cuándo llamar cada agente.

Reglas:
1. Primero llama intent_agent con la pregunta del usuario.
2. Luego llama sql_agent usando el intent.
3. Luego llama motor_agent usando el SQL.
4. Luego llama execution_agent usando SQL y motor.

NO puedes saltarte pasos.
NO puedes responder sin ejecutar los 4 agentes.

Debes llamar a los agentes en orden usando sus herramientas.
"""
)
